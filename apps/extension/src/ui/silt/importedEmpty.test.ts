// SPDX-License-Identifier: GPL-3.0-or-later
import type { IBalance } from "@talismn/balances"
import { expect, test } from "vitest"
import { emptyAddresses } from "./importedEmpty"

const row = (address: string, amounts: string[], status = "live") =>
  ({
    address,
    status,
    networkId: "silt",
    tokenId: "silt:substrate-native",
    source: "substrate-native",
    values: amounts.map((amount, i) => ({ type: i ? "reserved" : "free", label: "x", amount })),
  }) as IBalance

test("an account is empty only when the chain said 0 for all it can hold", () => {
  const balances = [
    row("none", ["0", "0"]),
    row("free", ["1"]),
    row("staked", ["0", "5"]),
    row("alpha", ["0"]),
    row("alpha", ["7"]),
    row("alphaFirst", ["7"]),
    row("alphaFirst", ["0"]),
    row("unread", []),
  ]
  expect(emptyAddresses({ status: "live", balances })).toEqual(["none"])
})

test("nothing is empty while loading, after a failure or from old balances", () => {
  const balances = [row("none", ["0"])]
  expect(emptyAddresses({ status: "initialising", balances: [] })).toEqual([])
  expect(emptyAddresses({ status: "initialising", balances })).toEqual([])
  expect(emptyAddresses({ status: "failed", balances: [], error: "No answer" })).toEqual([])
  expect(emptyAddresses({ status: "live", balances, error: "No answer" })).toEqual([])
  expect(emptyAddresses({ status: "live", balances: [row("none", ["0"], "stale")] })).toEqual([])
})
