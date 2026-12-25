// SPDX-License-Identifier: GPL-3.0-or-later
import { beforeEach, expect, test, vi } from "vitest"

const { siltHeld } = vi.hoisted(() => ({ siltHeld: vi.fn() }))
vi.mock("./chain/reads", async (original) => ({
  ...(await original<typeof import("./chain/reads")>()),
  siltBalance: async () => ({ free: 5n, reserved: 20n, frozen: 0n, nonce: 1 }),
  alphaPositions: async () => [],
  siltHeld,
}))

import { readBalances } from "./balances"
import type { SiltConnection } from "./streams"

const read = async () => {
  const connection = { client: {}, network: { id: "testnet" } } as unknown as SiltConnection
  const [silt] = await readBalances(connection, ["5F"])
  return silt.values?.filter((v) => v.type === "reserved").map((v) => [v.label, v.amount])
}
beforeEach(() => {
  siltHeld.mockReset()
})

test("reserved SILT is shown by what it is held for", async () => {
  siltHeld.mockResolvedValue({ staked: 12n, orders: 8n })
  expect(await read()).toEqual([
    ["staked", "12"],
    ["orders", "8"],
  ])
})

test("what it is held for can't be read: the account stays, its SILT as reserved (BH-1)", async () => {
  siltHeld.mockRejectedValue(new Error("no answer"))
  expect(await read()).toEqual([["reserved", "20"]])
})
