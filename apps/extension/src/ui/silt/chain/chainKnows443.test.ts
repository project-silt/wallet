// SPDX-License-Identifier: GPL-3.0-or-later
// 4.4.3 (a), changed in 4.5.0 (BH-27, Lee Dec 22): only a first-chain account carried over at
// genesis counts by its record, a v1 MlDsaAccounts record (descriptor [2, 11]). An Accounts record
// alone no longer makes an account known; signing (nonce > 0) does.
import { describe, expect, test } from "vitest"
import type { SiltClient } from "./client"
import { chainKnows } from "./recipients"

const OLD = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY" // v1 MlDsaAccounts record only
const NEW = "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty" // Accounts record only
const NONE = "5FLSigC9HGRKVhB9FiEo4Y3koPsNmBmLJbpXg2mp1hXcS59Y" // no record, nonce 0, no SILT
const FAILS = "5DAAnrj7VHTznn2AWBemMuyBwZWs6FNFjdyVXUeYum3PTXFy" // the Accounts read fails

const enc = (s: string) => new TextEncoder().encode(s)
const dec = (hex: string) =>
  new TextDecoder().decode(
    Uint8Array.from(hex.slice(2).match(/../g) ?? [], (b) => Number.parseInt(b, 16))
  )

/** A chain whose HashedAccounts maps are `maps`; `missing` maps aren't in its metadata. */
const fakeClient = (maps: Record<string, string[]>, missing: string[] = []) => {
  const reads: string[] = []
  const client = {
    storage: async () => ({ nonce: 0, data: { free: 0n, reserved: 0n, frozen: 0n } }),
    nonce: async () => 0,
    runtime: async () => ({
      storageKey: (pallet: string, item: string, [a]: string[]) => {
        if (pallet === "HashedAccounts" && missing.includes(item)) throw new Error("no such item")
        return enc(`${pallet}/${item}/${a}`)
      },
    }),
    call: async (_m: string, [key]: string[]) => {
      const [pallet, item, a] = dec(key).split("/")
      reads.push(`${pallet}.${item}`)
      if (a === FAILS && item === "Accounts") throw new Error("connection closed")
      // a carried-over v1 account's descriptor starts [2, 11]
      return maps[item]?.includes(a) ? "0x020b00" : null
    },
  } as unknown as SiltClient
  return { client, reads }
}

describe("chainKnows reads the v1 MlDsaAccounts record (4.5.0, BH-27)", () => {
  test("it reads MlDsaAccounts only", async () => {
    const { client, reads } = fakeClient({})
    await chainKnows(client, NONE)
    expect(reads).toEqual(["HashedAccounts.MlDsaAccounts"])
  })

  test("a v1 record is known; an Accounts record alone or neither is unknown", async () => {
    const { client } = fakeClient({ MlDsaAccounts: [OLD], Accounts: [NEW] })
    expect(await chainKnows(client, OLD)).toBe(true)
    expect(await chainKnows(client, NEW)).toBe(false)
    expect(await chainKnows(client, NONE)).toBe(false)
  })

  test("a failed read of either map counts as unknown (fail closed)", async () => {
    const { client } = fakeClient({ MlDsaAccounts: [], Accounts: [FAILS] })
    expect(await chainKnows(client, FAILS)).toBe(false)
  })

  test("a runtime without the Accounts map still finds MlDsaAccounts records", async () => {
    const { client } = fakeClient({ MlDsaAccounts: [OLD] }, ["Accounts"])
    expect(await chainKnows(client, OLD)).toBe(true)
    expect(await chainKnows(client, NONE)).toBe(false)
  })
})
