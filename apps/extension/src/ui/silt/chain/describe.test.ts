// SPDX-License-Identifier: GPL-3.0-or-later
// D7: every call is composed with the real Silt v2 runtime metadata, decoded back, and described.
import { describe, expect, test } from "vitest"
import { type DecodedCall, describeCall, transferOf } from "./describe"
import { nposRuntime } from "./fixtures/runtime"

const A = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
const SILT = 1_000_000_000n
const rt = nposRuntime()
const decoded = (pallet: string, fn: string, args: Record<string, unknown>) =>
  rt.decodeCall(rt.composeCall(pallet, fn, args)) as DecodedCall
const ctx = {
  symbol: (n: number) => `ALPHA-${n}`,
  nameOf: (a: string) => (a === A ? "Lee" : undefined),
  registrationBurn: 5n * SILT,
  offer: {
    id: 7n,
    netuid: 12,
    side: "Buy" as "Buy" | "Sell",
    amount: 2n * SILT,
    price: { n: 1, d: 2 },
    stakeTo: null,
  },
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
    expect(d.title).toBe("Buy 120 ALPHA-12 at 0.05 SILT each, max 6 SILT")
    // the number stands by the ticker once (W7, TK-1)
    expect(d.lines[0]).toEqual(["Subnet", "ALPHA-12 (SN12)"])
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
    expect(d.title).toBe("Sell 10 ALPHA-3 at 1.5 SILT each or better")
    expect(d.lines).toContainEqual(["Receive", "at least 15 SILT if it all fills"])
    expect(d.lines).toContainEqual(["Tokens come from", `your stake with Lee (${A})`])
    // the chain rests what is past the limit price, also with "Cancel"
    expect(d.notes[0]).toMatch(/waits on the book as an open order at this price/)
    expect(d.notes[0]).not.toMatch(/not filled at once is cancelled/)
  })

  test("an order never reads better than it is", () => {
    const order = (side: string) =>
      say("OrderBook", "place_offer", {
        netuid: 12,
        side,
        amount: 1_000_012_345n,
        price: { n: 228_423, d: 100_000 },
        stake_to: null,
        from_hotkey: null,
        on_limit: "Rest",
      })
    const buy = order("Buy")
    expect(buy.title).toBe("Buy 0.4377 ALPHA-12 at 2.2843 SILT each, max 1.0001 SILT")
    expect(buy.lines).toContainEqual(["Spend at most", "1.0001 SILT"])
    const sell = order("Sell")
    expect(sell.title).toBe("Sell ≈ 1.0001 ALPHA-12 at 2.2842 SILT each or better")
    expect(sell.lines).toContainEqual(["Receive", "at least 2.2842 SILT if it all fills"])
    for (const d of [buy, sell])
      expect([d.title, ...d.lines.flat()].join(" ")).not.toMatch(/\.\d{5}/)
  })

  test("staking", () => {
    expect(say("Staking", "bond", { value: 25n * SILT, payee: "Staked" }).title).toBe(
      "Stake 25 SILT"
    )
    expect(say("Staking", "bond", { value: 1n, payee: { Account: A } }).lines[1]).toEqual([
      "Rewards go to",
      `Lee (${A})`,
    ])
    const n = say("Staking", "nominate", { targets: [A] })
    expect(n.title).toBe("Stake behind 1 validator")
    expect(n.lines[0]).toEqual(["Validator", `Lee (${A})`])
    const u = say("Staking", "unbond", { value: 5n * SILT })
    expect(u.title).toBe("Unstake 5 SILT")
    expect(u.notes.join(" ")).toMatch(/free at once/)
    expect(say("Staking", "payout_stakers", { validator_stash: A, era: 7 }).title).toBe(
      `Pay out daily reward round 7 for validator Lee (${A})`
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

  test("a site's order says in its title which subnet it is for (W7, TK-1)", () => {
    const call = decoded("OrderBook", "place_offer", {
      netuid: 12,
      side: "Buy",
      amount: 6n * SILT,
      price: { n: 1, d: 20 },
      stake_to: null,
      from_hotkey: null,
      on_limit: "Rest",
    })
    const named = { ...ctx, symbol: () => "ORCA" }
    expect(describeCall(call, named).title).toBe("Buy 120 ORCA at 0.05 SILT each, max 6 SILT")
    expect(describeCall(call, { ...named, fromSite: true }).title).toBe(
      "Buy 120 ORCA (SN12) at 0.05 SILT each, max 6 SILT"
    )
  })

  test("an amount of nine decimals, and a tiny one", () => {
    const send = (value: bigint, exact = false) =>
      describeCall(decoded("Balances", "transfer_keep_alive", { dest: A, value }), {
        ...ctx,
        exact,
      }).lines[0][1]
    expect(send(1_234_567_890n)).toBe("≈ 1.2346 SILT")
    expect(send(1_234_567_890n, true)).toBe("1.23456789 SILT")
    expect(send(50_000n)).toBe("0.00005 SILT")
    expect(say("Staking", "unbond", { value: 1_234_567_890n }).title).toBe("Unstake ≈ 1.2345 SILT")
  })

  test("a price that never ends is marked and rounded to its worse side (W7, EX-1, EX-2)", () => {
    const third = { n: 1, d: 3 }
    const order = (side: string) =>
      describeCall(
        decoded("OrderBook", "place_offer", {
          netuid: 12,
          side,
          amount: SILT,
          price: third,
          stake_to: null,
          from_hotkey: null,
          on_limit: "Rest",
        }),
        { ...ctx, exact: true }
      ).lines
    expect(order("Buy")).toContainEqual(["Limit price", "≈ 0.333333333334 SILT or better"])
    expect(order("Sell")).toContainEqual(["Limit price", "≈ 0.333333333333 SILT or better"])
    const change = (price: { n: number; d: number }) =>
      say("OrderBook", "update_offer", { offer_id: 7, new_amount: SILT, new_price: price }).title
    expect(change(third)).toBe(
      "Change order #7: buy ALPHA-12 (SN12) with 1 SILT at 0.3334 SILT each or better"
    )
    expect(change({ n: 1, d: 4 })).toBe(
      "Change order #7: buy ALPHA-12 (SN12) with 1 SILT at 0.25 SILT each or better"
    )
  })

  test("the exact view of a call the wallet doesn't know leaves nothing out", () => {
    const call = decoded("System", "remark", { remark: "x".repeat(300) })
    expect(describeCall(call, ctx).lines[0][1]).toContain("…")
    expect(describeCall(call, { ...ctx, exact: true }).lines[0][1]).toContain("x".repeat(300))
  })

  test("a price of 0.00012345 keeps its digits, and is never better than signed", () => {
    const order = (side: string, exact = false) =>
      describeCall(
        decoded("OrderBook", "place_offer", {
          netuid: 12,
          side,
          amount: SILT,
          price: { n: 2469, d: 20_000_000 },
          stake_to: null,
          from_hotkey: null,
          on_limit: "Rest",
        }),
        { ...ctx, exact }
      )
    expect(order("Buy").lines).toContainEqual(["Limit price", "0.0001235 SILT or better"])
    expect(order("Sell").lines).toContainEqual(["Limit price", "0.0001234 SILT or better"])
    expect(order("Buy", true).lines).toContainEqual(["Limit price", "0.00012345 SILT or better"])
  })

  test("at most four decimals, marked, and every grain one click away", () => {
    const call = decoded("Balances", "transfer_keep_alive", {
      dest: A,
      value: 18_446_744_073_709_551_615n,
    })
    const d = describeCall(call, ctx)
    expect(d.title).toBe(`Send ≈ 18,446,744,073.7096 SILT to Lee (${A})`)
    expect(describeCall(call, { ...ctx, exact: true }).title).toBe(
      `Send 18,446,744,073.709551615 SILT to Lee (${A})`
    )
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

test("an amount that can't be read is never described as 0: the call isn't signed", () => {
  const args = (value: unknown) => [
    { name: "dest", value: "5x" },
    { name: "value", value },
  ]
  const send = (value: unknown) =>
    describeCall({
      call_module: "Balances",
      call_function: "transfer_keep_alive",
      call_args: args(value),
    } as never)
  expect(send(5n).known).toBe(true)
  for (const bad of [undefined, null, "5 SILT", {}, 1.5, true]) expect(send(bad).known).toBe(false)
})

describe("SD-8: every argument is there, readable and described, or it isn't signed", () => {
  const price = { n: 3, d: 2 }
  const order = { netuid: 3, amount: 10n * SILT, price, stake_to: null, on_limit: "Cancel" }
  const calls: [string, string, Record<string, unknown>][] = [
    ["Balances", "transfer_keep_alive", { dest: A, value: 5n }],
    ["Balances", "transfer_allow_death", { dest: A, value: 5n }],
    ["Balances", "transfer_all", { dest: A, keep_alive: false }],
    ["SubtensorModule", "transfer_alpha", { dest_coldkey: A, netuid: 3, amount: 5n }],
    ["SubtensorModule", "stake_alpha", { hotkey: A, netuid: 3, amount: 5n }],
    ["SubtensorModule", "unstake_alpha", { hotkey: A, netuid: 3, amount: 5n }],
    ["SubtensorModule", "register_network", { hotkey: A }],
    ["OrderBook", "place_offer", { ...order, side: "Buy", from_hotkey: null }],
    ["OrderBook", "place_offer", { ...order, side: "Sell", from_hotkey: A }],
    ["OrderBook", "update_offer", { offer_id: 7n, new_amount: 5n, new_price: price }],
    ["OrderBook", "update_offer", { offer_id: 7n, new_amount: 0n, new_price: price }],
    ["OrderBook", "cancel_offer", { offer_id: 7n }],
    ["Staking", "bond", { value: 5n, payee: "Staked" }],
    ["Staking", "bond_extra", { max_additional: 5n }],
    ["Staking", "unbond", { value: 5n }],
    ["Staking", "withdraw_unbonded", { num_slashing_spans: 0 }],
    ["Staking", "rebond", { value: 5n }],
    ["Staking", "nominate", { targets: [A] }],
    ["Staking", "chill", {}],
    ["Staking", "set_payee", { payee: "Stash" }],
    ["Staking", "payout_stakers", { validator_stash: A, era: 4 }],
    ["Staking", "payout_stakers_by_page", { validator_stash: A, era: 4, page: 0 }],
    ["Staking", "validate", { prefs: { commission: 0, blocked: false } }],
  ]
  test.each(calls)("%s.%s", (pallet, fn, args) => {
    const call = decoded(pallet, fn, args)
    const known = (call_args: DecodedCall["call_args"]) =>
      describeCall({ ...call, call_args }, ctx).known
    expect(known(call.call_args)).toBe(true)
    for (const [i, arg] of call.call_args.entries()) {
      const others = call.call_args.filter((_, j) => j !== i)
      expect(known([...others, { ...arg, name: `${arg.name}_new` }]), arg.name).toBe(false)
      expect(known(others), arg.name).toBe(false)
    }
    expect(known([...call.call_args, { name: "more", type: "u8", value: 1 }])).toBe(false)
  })
  test("no text ever holds an unread value", () => {
    for (const [pallet, fn, args] of calls)
      expect(JSON.stringify({ ...say(pallet, fn, args), spendSilt: "" })).not.toMatch(
        /undefined|NaN|null|\[object/
      )
  })
})

describe("WB-5: changing an order says what it was and what it becomes", () => {
  const change = (offer: object | undefined, new_amount: bigint, n = 1) =>
    describeCall(
      decoded("OrderBook", "update_offer", { offer_id: 7n, new_amount, new_price: { n, d: 4 } }),
      { ...ctx, offer: offer && { ...ctx.offer, ...offer } }
    )
  test("a buy: subnet, old and new terms, and only the difference is spent", () => {
    const d = change({}, 5n * SILT)
    expect(d.lines).toEqual([
      ["Order", "#7, a buy"],
      ["Subnet", "ALPHA-12 (SN12)"],
      ["Now", "2 SILT at 0.5 SILT each"],
      ["Changed to", "5 SILT at 0.25 SILT each"],
      ["Buy", "at least 20 ALPHA-12 if it all fills"],
      ["Added from your balance", "3 SILT"],
    ])
    expect(d.notes[0]).toMatch(/can trade at once/)
    expect(d.spendSilt).toBe(3n * SILT)
    expect(change({}, SILT).spendSilt).toBe(0n)
    expect(change({}, SILT).lines).toContainEqual(["Back to your balance", "1 SILT"])
  })
  test("a sell takes no SILT", () => {
    const d = change({ side: "Sell" }, 100n * SILT)
    expect(d.title).toBe("Change order #7: sell 100 ALPHA-12 (SN12) at 0.25 SILT each or better")
    expect(d.lines).toContainEqual(["Receive", "at least 25 SILT if it all fills"])
    expect(d.lines).toContainEqual(["Added from your balance", "98 ALPHA-12"])
    expect(d.spendSilt).toBe(0n)
  })
  test("not signed without that very order; a cancel needs none", () => {
    expect(change(undefined, SILT).known).toBe(false)
    expect(change({ id: 8n }, SILT).known).toBe(false)
    expect(change(undefined, 0n).title).toBe("Cancel order #7")
  })
})

test("WB-9: registering a subnet isn't signed while its price isn't known", () => {
  const call = decoded("SubtensorModule", "register_network", { hotkey: A })
  expect(describeCall(call, { ...ctx, registrationBurn: undefined }).known).toBe(false)
  expect(describeCall(call, ctx).lines).toContainEqual(["Burn", "5 SILT (current price)"])
  expect(describeCall(call, ctx).spendSilt).toBe(5n * SILT)
})

test("AC-2: an argument the chain refuses for that side isn't signed", () => {
  const order = { netuid: 3, amount: 5n * SILT, price: { n: 1, d: 2 }, on_limit: "Rest" }
  const place = (side: string, stake_to: string | null, from_hotkey: string | null) =>
    say("OrderBook", "place_offer", { ...order, side, stake_to, from_hotkey }).known
  expect([place("Buy", A, null), place("Sell", null, A)]).toEqual([true, true])
  expect([place("Buy", null, A), place("Sell", A, null)]).toEqual([false, false])
})

describe("transferOf: the amount in Activity", () => {
  const call = (module: string, fn: string, args: Record<string, unknown>): DecodedCall => ({
    call_module: module,
    call_function: fn,
    call_args: Object.entries(args).map(([name, value]) => ({ name, type: "", value })),
  })

  test("SILT and alpha transfers", () => {
    expect(transferOf(call("Balances", "transfer_keep_alive", { dest: "5x", value: 7n }))).toEqual({
      value: "7",
      to: "5x",
    })
    expect(
      transferOf(
        call("SubtensorModule", "transfer_alpha", { dest_coldkey: "5x", netuid: 2, amount: 9 })
      )
    ).toEqual({ value: "9", to: "5x", netuid: 2 })
  })

  test("nothing for other calls, or when a value can't be read", () => {
    expect(transferOf(call("Staking", "bond", { value: 7n, payee: "Staked" }))).toBeUndefined()
    expect(transferOf(call("Balances", "transfer_keep_alive", { dest: "5x" }))).toBeUndefined()
  })
})

test("the subnet's number stands by its ticker in every alpha title (W7, TK-1)", () => {
  const orca = { ...ctx, symbol: () => "ORCA" }
  const call = (call_function: string, args: Record<string, unknown>) => ({
    call_module: "SubtensorModule",
    call_function,
    call_args: Object.entries(args).map(([name, value]) => ({ name, type: "", value })),
  })
  const to = "5D6FeUcf4HZVV7oJq6FaGoHKwCjjWSPgvoDyu5fUtLXBugsH"
  for (const c of [
    call("transfer_alpha", { netuid: 2, amount: 5_000_000_000, dest_coldkey: to }),
    call("stake_alpha", { netuid: 2, amount: 5_000_000_000, hotkey: to }),
    call("unstake_alpha", { netuid: 2, amount: 5_000_000_000, hotkey: to }),
  ]) {
    const d = describeCall(c, orca)
    expect(d.title).toContain("5 ORCA (SN2)")
    expect(d.lines[0][1]).toContain("5 ORCA")
  }
  // without a ticker the unit has the number itself
  const none = describeCall(
    call("transfer_alpha", { netuid: 2, amount: 5_000_000_000, dest_coldkey: to }),
    { ...ctx, symbol: () => "SN2" }
  )
  expect(none.title).toContain("Send 5 SN2 to")
})
