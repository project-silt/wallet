// SPDX-License-Identifier: GPL-3.0-or-later
// The Staking form's "Rewards go to" choice (Lee, Dec 18; siltapp Stake.tsx 5770233).
import { describe, expect, test } from "vitest"
import { payeeChoiceOf, payeeDraft } from "./payee"

describe("the form's choice", () => {
  test("rewards to the stake or the free balance are a choice; elsewhere is none", () => {
    expect(payeeChoiceOf({ kind: "stake" })).toBe("Staked")
    expect(payeeChoiceOf({ kind: "free" })).toBe("Stash")
    expect(payeeChoiceOf({ kind: "nobody" })).toBeNull()
    expect(payeeChoiceOf({ kind: "elsewhere", account: "5X" })).toBeNull()
    expect(payeeChoiceOf({ kind: "own", account: "5Y" })).toBeNull()
    expect(payeeChoiceOf({ kind: "unreadable" })).toBeNull()
    expect(payeeChoiceOf(undefined)).toBeNull()
  })
  test("saving a change signs set_payee with it", () => {
    expect(payeeDraft("5A", "0xg", "Stash")).toEqual({
      address: "5A",
      genesis: "0xg",
      call: { pallet: "Staking", name: "set_payee", params: { payee: "Stash" } },
      summary: "Send staking rewards to my free balance",
    })
    expect(payeeDraft("5A", "0xg", "Staked").call.params).toEqual({ payee: "Staked" })
    expect(payeeDraft("5A", "0xg", "Staked").summary).toBe("Send staking rewards to my stake")
  })
})
