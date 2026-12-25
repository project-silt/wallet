// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, bug hunt BH-30, 31 and 32 (Dec 22).
// BH-30: Subnet tools said "Last weights: block N" for a hotkey that never set weights. Registering
//   writes the registration block as its last update; until a later one, it is "Never set".
// BH-31: the same page named amounts "SN2" where the rest of the wallet says ORCA.
// BH-32: a staked 0.1 ORCA held as 0.099999999 read "0.09" in My positions. It is cut to four
//   decimals now, as other amounts, never rounded up: 0.0999.
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, test } from "vitest"
import type { SiltClient } from "./chain/client"
import { neuronWeights, weightsState } from "./chain/subnetTools"
import { amount } from "./format"

const HOTKEY = "5FTJBV4dXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXbp4uus"
const UID = 8

const chain = (lastUpdate: number, registeredAt: number, weights: unknown[] = []) => {
  const store: Record<string, unknown> = {
    ValidatorPermit: Array(16).fill(false),
    LastUpdate: Object.assign(Array(16).fill(0), { [UID]: lastUpdate }),
    Weights: weights,
    CommitRevealWeightsEnabled: false,
    RevealPeriodEpochs: 1,
    Tempo: 360,
    ActivityCutoffFactorMilli: 0,
    BlockAtRegistration: registeredAt,
  }
  return {
    storage: async (_: string, item: string) => (item === "Uids" ? UID : null),
    storageOrDefault: async (_: string, item: string) => store[item],
    storageMap: async () => [],
    bestNumber: async () => 340_000,
  } as unknown as SiltClient
}

describe("BH-30: a hotkey that never set weights", () => {
  test("its last update is its registration block: never set", async () => {
    const w = await neuronWeights(chain(337_803, 337_803), 2, HOTKEY)
    expect(w?.lastUpdate).toBeUndefined()
    expect(weightsState(w?.lastUpdate, w!.best, w!.cutoff).state).toBe("none")
  })

  test("a later update is when it set weights", async () => {
    const w = await neuronWeights(chain(339_000, 337_803, [[1, 65535]]), 2, HOTKEY)
    expect(w?.lastUpdate).toBe(339_000)
    expect(weightsState(w?.lastUpdate, w!.best, 10_000).state).toBe("active")
  })

  test("no registration block read (0): any update counts, as before", async () => {
    const w = await neuronWeights(chain(1_000, 0), 2, HOTKEY)
    expect(w?.lastUpdate).toBe(1_000)
  })
})

const src = (f: string) => readFileSync(path.resolve(__dirname, "..", f), "utf8")

test("BH-31: Subnet tools names the subnet's token, not SN2", () => {
  const page = src("apps/dashboard/routes/Settings/SubnetToolsPage.tsx")
  expect(page).toMatch(/<Earnings netuid=\{netuid\} hotkey=\{hotkey\} unit=\{name\} \/>/)
  expect(page).not.toMatch(/alphaUnit\(/)
})

test("BH-32: a position of 0.099999999 reads 0.0999, never 0.09 and never rounded up to 0.1", () => {
  expect(amount(99_999_999n, 4)).toBe("0.0999")
  expect(amount(99_999_999n, 2)).toBe("0.09")
  const positions = src("domains/TaoDashboard/subnet/components/sidebar/TabPositions.tsx")
  expect(positions).toMatch(/fixed=\{4\}/)
})
