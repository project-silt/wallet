// SPDX-License-Identifier: GPL-3.0-or-later
// 4.4.3 (a): a HashedAccounts record in either map, MlDsaAccounts or Accounts, means the chain
// knows an account, as siltcli's chain_knows reads them (address_rules.py).
import { describe, expect, test } from "vitest"
import type { SiltClient } from "./client"
import { chainKnows, HASHED_RECORDS } from "./recipients"

const OLD = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY" // MlDsaAccounts record only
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
      return maps[item]?.includes(a) ? "0x01" : null
    },
  } as unknown as SiltClient
  return { client, reads }
}

describe("4.4.3: chainKnows reads both HashedAccounts maps", () => {
  test("it reads MlDsaAccounts and Accounts, as siltcli does", async () => {
    expect([...HASHED_RECORDS]).toEqual(["MlDsaAccounts", "Accounts"])
    const { client, reads } = fakeClient({})
    await chainKnows(client, NONE)
    expect(reads.sort()).toEqual(["HashedAccounts.Accounts", "HashedAccounts.MlDsaAccounts"])
  })

  test("a record in either map is known; neither is unknown", async () => {
    const { client } = fakeClient({ MlDsaAccounts: [OLD], Accounts: [NEW] })
    expect(await chainKnows(client, OLD)).toBe(true)
    expect(await chainKnows(client, NEW)).toBe(true)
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
