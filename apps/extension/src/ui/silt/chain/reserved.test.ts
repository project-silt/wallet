// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from "vitest"
import type { SiltClient } from "./client"
import { reservedParts, siltHeld } from "./reads"

const held = (holds: unknown) =>
  siltHeld({ storage: async () => holds } as unknown as SiltClient, "5F")

test("what reserved SILT is held for", async () => {
  expect(
    await held([
      { id: { Staking: "Staking" }, amount: 12n },
      { id: { OrderBook: "OfferDeposit" }, amount: 3n },
      { id: { OrderBook: "OfferEscrow" }, amount: 4n },
      { id: { Preimage: "Preimage" }, amount: 5n },
    ])
  ).toEqual({ staked: 12n, orders: 7n })
  expect(await held(null)).toEqual({ staked: 0n, orders: 0n })
})

test("its parts add up to the reserved amount", () => {
  expect(reservedParts(24n, { staked: 12n, orders: 7n })).toEqual([
    { label: "staked", amount: 12n },
    { label: "orders", amount: 7n },
    { label: "reserved", amount: 5n },
  ])
  expect(reservedParts(12n, { staked: 12n, orders: 0n })).toEqual([
    { label: "staked", amount: 12n },
  ])
  expect(reservedParts(0n, { staked: 0n, orders: 0n })).toEqual([{ label: "reserved", amount: 0n }])
  // two blocks apart
  expect(reservedParts(10n, { staked: 12n, orders: 0n })).toEqual([
    { label: "reserved", amount: 10n },
  ])
})
