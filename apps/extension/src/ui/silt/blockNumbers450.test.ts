// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, BH-5 (bug hunt; Lee's decision, Dec 22): people see one block numbering everywhere,
// chain height + SubtensorModule.SiltHeightOffset, as Siltapp shows it. The wallet showed the raw
// height: its "block #337313" opened an unrelated block in Siltapp, where the transfer is #450,743
// (testnet offset 113,430). Stored and looked-up numbers stay raw; only what is shown changes.
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import type { SiltClient } from "./chain/client"
import { heightOffset, shownBlock } from "./chain/reads"

const fakeClient = (opts: { offset?: number | null; missing?: boolean; fails?: boolean }) => {
  const reads: string[] = []
  const client = {
    runtime: async () => ({
      storageKey: (pallet: string, item: string) => {
        if (opts.missing) throw new Error("no such item")
        return `${pallet}.${item}`
      },
    }),
    storageOrDefault: async (pallet: string, item: string) => {
      reads.push(`${pallet}.${item}`)
      if (opts.fails) throw new Error("connection closed")
      return opts.offset ?? 0
    },
  } as unknown as SiltClient
  return { client, reads }
}

describe("the offset", () => {
  test("is read from SubtensorModule.SiltHeightOffset", async () => {
    const { client, reads } = fakeClient({ offset: 113_430 })
    expect(await heightOffset(client)).toBe(113_430)
    expect(reads).toEqual(["SubtensorModule.SiltHeightOffset"])
  })

  test("is 0 on a runtime without it, and a failed read throws rather than guessing", async () => {
    expect(await heightOffset(fakeClient({ missing: true }).client)).toBe(0)
    await expect(heightOffset(fakeClient({ fails: true }).client)).rejects.toThrow()
  })
})

describe("the number shown", () => {
  test("is chain height + offset: the bug hunt's transfer, 337313 on testnet, is 450743", () => {
    expect(shownBlock(337_313, 113_430)).toBe(450_743)
    expect(shownBlock("337313", 113_430)).toBe(450_743)
    expect(shownBlock(5, 400_000)).toBe(400_005)
  })

  test("is nothing, never the raw height, while the offset isn't known", () => {
    expect(shownBlock(337_313, undefined)).toBeUndefined()
    expect(shownBlock(undefined, 113_430)).toBeUndefined()
    expect(shownBlock("x", 113_430)).toBeUndefined()
  })

  test("is nothing for a number from another network than the one in use", () => {
    expect(shownBlock(337_313, 113_430, { of: "mainnet", inUse: "testnet" })).toBeUndefined()
    expect(shownBlock(337_313, 113_430, { of: "testnet", inUse: "testnet" })).toBe(450_743)
  })
})

describe("every block number people see goes through useShownBlock", () => {
  const src = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8")
  test.each([
    ["the success screen (send and others)", "domains/Transactions/TxProgress.tsx"],
    ["the swap and trade success screen", "domains/Swap/components/SwapProgress.tsx"],
    ["the stake success screen", "domains/Staking/Bittensor/components/SiltTxProgress.tsx"],
    ["Activity's transaction details", "domains/Transactions/TxHistory/TxHistoryModal.tsx"],
    [
      "Subnet tools (last payout, last weights)",
      "apps/dashboard/routes/Settings/SubnetToolsPage.tsx",
    ],
    ["the Network page", "apps/dashboard/routes/Settings/NetworkPage.tsx"],
  ])("%s", (_name, path) => {
    const s = src(path)
    expect(s).toContain("useShownBlock(")
    // no raw height reaches the text
    expect(s).not.toMatch(/>\s*\{tx\.blockNumber\}/)
    expect(s).not.toMatch(/(lastPayout|lastUpdate|\.best)\.toLocaleString/)
  })
})
