// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from "vitest"
import { maxSilt } from "./maxSend"

const b = (free: bigint, frozen = 0n, reserved = 0n) => ({ free, frozen, reserved, nonce: 0 })

test("the fee and the minimum balance stay behind", () => {
  expect(maxSilt(b(1_000n), 10n, 5n)).toBe(985n)
})

test("locked SILT stays behind, and covers the minimum balance", () => {
  expect(maxSilt(b(1_000n, 400n), 10n, 5n)).toBe(595n)
  // reserved SILT counts towards the lock first
  expect(maxSilt(b(1_000n, 400n, 300n), 10n, 5n)).toBe(895n)
  expect(maxSilt(b(1_000n, 400n, 400n), 10n, 5n)).toBe(985n)
})

test("never below zero", () => {
  expect(maxSilt(b(12n), 10n, 5n)).toBe(0n)
  expect(maxSilt(b(0n), 10n, 5n)).toBe(0n)
})
