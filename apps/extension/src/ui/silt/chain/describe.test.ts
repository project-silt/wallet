// SPDX-License-Identifier: GPL-3.0-or-later
// D7: every call is composed with the real Silt v2 runtime metadata, decoded back, and described.
import { describe, expect, test } from "vitest"
import { type DecodedCall, describeCall } from "./describe"
import { nposRuntime } from "./fixtures/runtime"

const A = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
const SILT = 1_000_000_000n
const rt = nposRuntime()
const decoded = (pallet: string, fn: string, args: Record<string, unknown>) =>
  rt.decodeCall(rt.composeCall(pallet, fn, args)) as DecodedCall
const ctx = {
  symbol: (n: number) => `ALPHA-${n}`,
  nameOf: (a: string) => (a === A ? "Lee" : undefined),
}
const say = (pallet: string, fn: string, args: Record<string, unknown>) =>
  describeCall(decoded(pallet, fn, args), ctx)

describe("plain-word previews", () => {
  test("the plan's example order", () => {
    const d = say("OrderBook", "place_offer", {
      netuid: 12,
      side: "Buy",
      amount: 6n * SILT,
      price: { n: 1, d: 20 },
      stake_to: null,
      from_hotkey: null,
      on_limit: "Rest",
    })
    expect(d.title).toBe("Place buy order: 120 ALPHA-12 at 0.05 SILT each, max 6 SILT")
    expect(d.spendSilt).toBe(6n * SILT)
    expect(d.known).toBe(true)
  })

  test("sell order from stake, fill or cancel", () => {
    const d = say("OrderBook", "place_offer", {
      netuid: 3,
      side: "Sell",
      amount: 10n * SILT,
      price: { n: 3, d: 2 },
      stake_to: null,
      from_hotkey: A,
      on_limit: "Cancel",
    })
    expect(d.title).toBe("Place sell order: 10 ALPHA-3 at 1.5 SILT each, min 15 SILT")
    expect(d.lines).toContainEqual(["Alpha comes from", `your stake with Lee (${A})`])
    expect(d.notes[0]).toMatch(/cancelled and refunded/)
  })

  test("staking", () => {
    expect(say("Staking", "bond", { value: 25n * SILT, payee: "Staked" }).title).toBe(
      "Stake 25 SILT for nominating"
    )
    expect(say("Staking", "bond", { value: 1n, payee: { Account: A } }).lines[1]).toEqual([
      "Rewards go",
      `Lee (${A})`,
    ])
    const n = say("Staking", "nominate", { targets: [A] })
    expect(n.title).toBe("Nominate 1 validator")
    expect(n.lines[0]).toEqual(["Validators", `Lee (${A})`])
    const u = say("Staking", "unbond", { value: 5n * SILT })
    expect(u.title).toBe("Unstake 5 SILT")
    expect(u.notes.join(" ")).toMatch(/free at once/)
    expect(say("Staking", "payout_stakers", { validator_stash: A, era: 7 }).title).toBe(
      `Pay out era 7 rewards for validator Lee (${A})`
    )
  })

  test("auto-buy is not a wallet call (removed from Silt v2)", () => {
    // The pallet is gone from the runtime, so hand the wallet the decoded shape directly.
    const d = describeCall({
      call_module: "AutoBuy",
      call_function: "set_plan",
      call_args: [{ name: "plan", value: [] }],
    } as unknown as DecodedCall)
    expect(d.known).toBe(false)
  })

  test("large amounts keep every grain", () => {
    const d = say("Balances", "transfer_keep_alive", {
      dest: A,
      value: 18_446_744_073_709_551_615n,
    })
    expect(d.title).toBe(`Send 18,446,744,073.709551615 SILT to Lee (${A})`)
    expect(d.spendSilt).toBe(18_446_744_073_709_551_615n)
  })

  test("unknown calls are refused", () => {
    const batch = decoded("Utility", "batch", { calls: [rt.composeCall("Staking", "chill", {})] })
    const d = describeCall(batch)
    expect(d.known).toBe(false)
    expect(d.notes[0]).toMatch(/won't sign/)
  })

  test("every call the wallet or a site can send is described", () => {
    const calls: [string, string, Record<string, unknown>][] = [
      ["Balances", "transfer_keep_alive", { dest: A, value: 1n }],
      ["SubtensorModule", "transfer_alpha", { dest_coldkey: A, netuid: 2, amount: 1n }],
      ["SubtensorModule", "stake_alpha", { hotkey: A, netuid: 2, amount: 1n }],
      ["SubtensorModule", "unstake_alpha", { hotkey: A, netuid: 2, amount: 1n }],
      ["SubtensorModule", "register_network", { hotkey: A }],
      ["OrderBook", "update_offer", { offer_id: 4n, new_amount: 0n, new_price: { n: 1, d: 1 } }],
      ["OrderBook", "cancel_offer", { offer_id: 4n }],
      ["Staking", "bond_extra", { max_additional: 1n }],
      ["Staking", "withdraw_unbonded", { num_slashing_spans: 0 }],
      ["Staking", "chill", {}],
      ["Staking", "set_payee", { payee: "Stash" }],
    ]
    for (const [p, f, args] of calls) {
      const d = say(p, f, args)
      expect(d.known, `${p}.${f}`).toBe(true)
      expect(d.title).not.toMatch(/undefined|NaN|\[object/)
    }
  })
})
