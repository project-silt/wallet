// SPDX-License-Identifier: GPL-3.0-or-later
// Plain-word previews (plan task D7). The review screen decodes the exact call bytes it is about
// to sign and describes them here, so what the user approves is what the chain receives,
// whichever screen or site asked for it. A call this file can't describe is not signed.
import type { Offer } from "./reads"
import {
  alphaUnit,
  formatAmount,
  formatPrice,
  showAmount,
  showExact,
  showPrice,
  signingUnit,
  toBig,
} from "./units"
import type { ValidatorLabels } from "./validatorNames"

/** A call as bittensor-core's `Runtime.decodeCall` returns it. */
export type DecodedCall = {
  call_module: string
  call_function: string
  call_args: { name: string; type: string; value: unknown }[]
}

export type DescribeContext = {
  /** ticker for a subnet's alpha, e.g. "ORCA", else "SN12" */
  symbol?: (netuid: number) => string
  /** a saved or own account name for an address */
  nameOf?: (address: string) => string | undefined
  /** what a validator is called here (validatorNames.ts); the full address is in `exact` */
  validators?: ValidatorLabels
  /** the account that signs */
  signer?: string
  /** current subnet registration burn, in grains of SILT */
  registrationBurn?: bigint
  /** when the next subnet registration can land, in words (rc11: one a day, network-wide) */
  registrationWhen?: string
  /** the order book's refundable offer deposit, in grains of SILT */
  offerDeposit?: bigint
  /** the order an update_offer changes, as it is now: without it the call isn't signed (WB-5) */
  offer?: Offer
  /** eras a validator waits to unstake (28 on mainnet) */
  bondingDuration?: number
  /** every digit of every amount and price, one click away; else as the wallet shows them */
  exact?: boolean
  /** a website chose the call: the title itself says which subnet (W7, TK-1) */
  fromSite?: boolean
}

/** Shown once in a review that names a validator: the name proves nothing (W7, 4.3.3). */
export const NAME_NOTE = "A validator's name is chosen by its owner."

export type Description = {
  /** one line, e.g. "Buy 120 ORCA at 0.05 SILT each, max 6 SILT" */
  title: string
  lines: [string, string][]
  /** consequences the user should read: locks, forfeits, permanence */
  notes: string[]
  /** most SILT this call can take from the account's free balance, fee not included */
  spendSilt: bigint
  /** false: the wallet doesn't understand this call and must not sign it */
  known: boolean
}

const MAX_NOMINATIONS = 16

const textOf = (value: unknown): string => {
  if (typeof value !== "string" || !value) throw new Error("Not an account")
  return value
}

const priceOf = (value: unknown): { n: number; d: number } => {
  const { n, d } = (value ?? {}) as { n: unknown; d: unknown }
  if (toBig(n) <= 0n || toBig(d) <= 0n) throw new Error("Not a price")
  return { n: Number(toBig(n)), d: Number(toBig(d)) }
}

const oneOf = <T extends string>(value: unknown, ...names: T[]): T => {
  const [name] = variant(value)
  if (!names.includes(name as T)) throw new Error(`Unknown choice ${name}`)
  return name as T
}

const variant = (v: unknown): [string, unknown] => {
  if (typeof v === "string") return [v, undefined]
  if (v && typeof v === "object") {
    const [k] = Object.keys(v)
    return [k, (v as Record<string, unknown>)[k]]
  }
  return [String(v), undefined]
}

/**
 * Describe a decoded call in plain words. Unknown calls come back with `known: false` and the
 * raw pallet, function and arguments, so the review can show them and refuse to sign.
 */
export function describeCall(call: DecodedCall, ctx: DescribeContext = {}): Description {
  // An argument that is missing, can't be read or isn't mentioned is never shown as 0 or left
  // out: the call isn't signed (audit SD-8).
  const unread = new Map(call.call_args.map((x) => [x.name, x.value]))
  const args = new Map(unread)
  const a = new Proxy({} as Record<string, unknown>, {
    get: (_, name) => {
      if (!args.has(String(name))) throw new Error(`The call has no ${String(name)}`)
      unread.delete(String(name))
      return args.get(String(name))
    },
  })
  try {
    const description = describeKnown(call, a, ctx)
    return unread.size ? unknown(call, ctx) : description
  } catch {
    return unknown(call, ctx)
  }
}

/** What a plain transfer sends and to whom, for the Activity list. `netuid`: alpha, not SILT. */
export type Transfer = { value: string; to: string; netuid?: number }

/** Undefined for every other call, and for one that can't be read. */
export function transferOf(call: DecodedCall): Transfer | undefined {
  const arg = (name: string) => call.call_args.find((x) => x.name === name)?.value
  try {
    switch (`${call.call_module}.${call.call_function}`) {
      case "Balances.transfer_keep_alive":
      case "Balances.transfer_allow_death":
        return { value: toBig(arg("value")).toString(), to: textOf(arg("dest")) }
      case "SubtensorModule.transfer_alpha":
        return {
          value: toBig(arg("amount")).toString(),
          to: textOf(arg("dest_coldkey")),
          netuid: Number(toBig(arg("netuid"))),
        }
    }
  } catch {}
  return undefined
}

function describeKnown(
  call: DecodedCall,
  a: Record<string, unknown>,
  ctx: DescribeContext
): Description {
  const sym = (n: unknown) => {
    const netuid = Number(toBig(n))
    return signingUnit(netuid, ctx.symbol?.(netuid))
  }
  // beside the number that the title or the first line gives (W7, TK-1)
  const ticker = (n: unknown) => {
    const netuid = Number(toBig(n))
    return ctx.symbol?.(netuid) ?? alphaUnit(netuid)
  }
  /** a limit: the least you get, or the most this can take ("up") */
  const num = (g: bigint, round?: "up") => (ctx.exact ? formatAmount(g, 9) : showAmount(g, round))
  const silt = (g: bigint, round?: "up") => `${num(g, round)} SILT`
  /** the very amount that is signed: "≈" where digits are left out, up if it leaves the account */
  const amt = (g: bigint, round: "up" | "down" = "up") =>
    ctx.exact ? formatAmount(g, 9) : showExact(g, round)
  // a limit is rounded to its worse side. Where that can't be told it is marked (W7, EX-2)
  const each = (p: { n: number; d: number }, round: "up" | "down" | "near") =>
    `${ctx.exact || round === "near" ? showPrice(p, round, ctx.exact) : formatPrice(p, round)} SILT`
  const who = (address: unknown) => {
    const s = textOf(address)
    const name = ctx.nameOf?.(s)
    return name ? `${name} (${s})` : s
  }
  let isNamed = false
  /** a validator the call names but doesn't pay */
  const validator = (address: unknown) => {
    const s = textOf(address)
    const label = ctx.exact || ctx.nameOf?.(s) ? undefined : ctx.validators?.[s]
    if (!label) return who(s)
    isNamed ||= label.hasName
    return label.text
  }
  const fn = `${call.call_module}.${call.call_function}`
  const d = (
    title: string,
    lines: [string, string][],
    notes: string[] = [],
    spendSilt = 0n
  ): Description => ({
    title,
    lines,
    notes: isNamed ? [...notes, NAME_NOTE] : notes,
    spendSilt,
    known: true,
  })

  switch (fn) {
    // ---- SILT ----
    case "Balances.transfer_keep_alive":
    case "Balances.transfer_allow_death": {
      const v = toBig(a.value)
      return d(
        `Send ${amt(v)} SILT to ${who(a.dest)}`,
        [
          ["Send", `${amt(v)} SILT`],
          ["To", who(a.dest)],
        ],
        [],
        v
      )
    }
    case "Balances.transfer_all":
      return d(
        `Send all your SILT to ${who(a.dest)}`,
        [
          ["Send", a.keep_alive ? "all free SILT except the minimum balance" : "all free SILT"],
          ["To", who(a.dest)],
        ],
        ["This empties the account's free SILT."]
      )

    // ---- alpha ----
    case "SubtensorModule.transfer_alpha": {
      const v = toBig(a.amount)
      return d(`Send ${amt(v)} ${sym(a.netuid)} to ${who(a.dest_coldkey)}`, [
        ["Send", `${amt(v)} ${ticker(a.netuid)} from your unstaked balance`],
        ["To", who(a.dest_coldkey)],
      ])
    }
    case "SubtensorModule.transfer_stake": {
      // the wallet sends it only within one subnet; anything else is read as unknown
      if (toBig(a.origin_netuid) !== toBig(a.destination_netuid))
        throw new Error("A stake transfer between subnets")
      const v = toBig(a.alpha_amount)
      return d(
        `Send ${amt(v)} ${sym(a.origin_netuid)}, staked behind ${validator(a.hotkey)}, to ${who(a.destination_coldkey)}`,
        [
          ["Send", `${amt(v)} ${ticker(a.origin_netuid)}, staked`],
          ["Validator", validator(a.hotkey)],
          ["To", who(a.destination_coldkey)],
        ],
        [
          "It stays staked with this validator. The receiver owns it from then on and can unstake it.",
        ]
      )
    }
    case "SubtensorModule.stake_alpha": {
      const v = toBig(a.amount)
      return d(`Stake ${amt(v)} ${sym(a.netuid)} to validator ${validator(a.hotkey)}`, [
        ["Stake", `${amt(v)} ${ticker(a.netuid)}`],
        ["Validator", validator(a.hotkey)],
      ])
    }
    case "SubtensorModule.unstake_alpha": {
      const v = toBig(a.amount)
      return d(`Unstake ${amt(v, "down")} ${sym(a.netuid)} from validator ${validator(a.hotkey)}`, [
        ["Unstake", `${amt(v, "down")} ${ticker(a.netuid)}, back to your unstaked balance`],
        ["Validator", validator(a.hotkey)],
      ])
    }
    case "SubtensorModule.register_network": {
      const burn = ctx.registrationBurn
      // the call itself names no price, so one that can't be read is never signed blind (WB-9)
      if (burn === undefined) throw new Error("The registration price isn't known")
      return d(
        "Register a new subnet",
        [
          ["Owner hotkey", who(a.hotkey)],
          ["Burn", `${silt(burn, "up")} (current price)`],
          ...(ctx.registrationWhen
            ? [["Next one allowed", ctx.registrationWhen] as [string, string]]
            : []),
        ],
        [
          "The registration burn is destroyed. It is not refunded. Subnets are permanent.",
          "The chain takes the price at the moment it registers. Too early, or if someone else registers first, it fails and only the fee is taken.",
        ],
        burn
      )
    }

    // ---- order book ----
    case "OrderBook.place_offer": {
      const side = oneOf(a.side, "Buy", "Sell")
      const onLimit = oneOf(a.on_limit, "Cancel", "Rest")
      const amount = toBig(a.amount)
      const price = priceOf(a.price)
      const stakeTo = a.stake_to
      const fromHotkey = a.from_hotkey
      // The chain refuses this (ArgumentNotForSide) and keeps the fee.
      if (side === "Buy" ? fromHotkey : stakeTo) throw new Error("Not for this side")
      const rate = each(price, side === "Buy" ? "up" : "down")
      const unit = ticker(a.netuid)
      const named = ctx.fromSite ? sym(a.netuid) : unit
      // the owner chose the ticker, so the number stands by it here, once (W7, TK-1)
      const subnet: [string, string] = ["Subnet", sym(a.netuid)]
      const deposit = ctx.offerDeposit ?? 0n
      // Past the limit price the rest always stays on the book, whatever `on_limit` says: "Cancel"
      // only counts when one order meets more offers than the chain takes at once.
      const rest = `Anything not filled at once waits on the book as an open order at this price until it fills or you cancel it${deposit ? `, with a refundable ${silt(deposit, "up")} deposit` : ""}. ${
        onLimit === "Cancel"
          ? "If it meets more offers than the chain takes at once, the rest is refunded instead."
          : "If it still matches offers after the most the chain takes at once, the rest is refunded instead."
      }`
      if (side === "Buy") {
        const alpha = (amount * BigInt(price.d)) / BigInt(price.n)
        return d(
          `Buy ${num(alpha)} ${named} at ${rate} each, max ${silt(amount, "up")}`,
          [
            subnet,
            ["Buy", `at least ${num(alpha)} ${unit} if it all fills`],
            ["Limit price", `${rate} or better`],
            ["Spend at most", silt(amount, "up")],
            [
              "Bought tokens go to",
              stakeTo
                ? `your stake with ${validator(stakeTo)}`
                : "your unstaked balance, or your auto-stake validator if you set one",
            ],
          ],
          [rest],
          amount + deposit
        )
      }
      const silted = (amount * BigInt(price.n)) / BigInt(price.d)
      return d(
        `Sell ${amt(amount)} ${named} at ${rate} each or better`,
        [
          subnet,
          ["Sell", `${amt(amount)} ${unit}`],
          ["Limit price", `${rate} or better`],
          ["Receive", `at least ${silt(silted)} if it all fills`],
          [
            "Tokens come from",
            fromHotkey ? `your stake with ${validator(fromHotkey)}` : "your unstaked balance",
          ],
        ],
        [rest],
        deposit
      )
    }
    case "OrderBook.update_offer": {
      const amount = toBig(a.new_amount)
      const newPrice = a.new_price
      if (amount === 0n)
        return d(
          `Cancel order #${toBig(a.offer_id)}`,
          [["Order", `#${toBig(a.offer_id)}`]],
          ["What is left of the order and its deposit come back to you."]
        )
      // The call says neither the side, nor the subnet, nor what the order was. It can trade at
      // once at its new price, so it is described from the order itself or not at all (WB-5).
      const id = toBig(a.offer_id)
      const was = ctx.offer
      if (!was || was.id !== id) throw new Error("The order it changes can't be read")
      const buy = oneOf(was.side, "Buy", "Sell") === "Buy"
      const price = priceOf(newPrice)
      const round = buy ? "up" : "down"
      const token = ticker(was.netuid)
      const unit = buy ? "SILT" : token
      const terms = (amount: bigint, p: { n: number; d: number }) =>
        `${amt(amount)} ${unit} at ${each(p, round)} each`
      const gets = buy
        ? (amount * BigInt(price.d)) / BigInt(price.n)
        : (amount * BigInt(price.n)) / BigInt(price.d)
      const more = amount - was.amount
      return d(
        `Change order #${id}: ${buy ? `buy ${sym(was.netuid)} with ${amt(amount)} SILT` : `sell ${amt(amount)} ${sym(was.netuid)}`} at ${each(price, round)} each or better`,
        [
          ["Order", `#${id}, ${buy ? "a buy" : "a sell"}`],
          ["Subnet", sym(was.netuid)],
          ["Now", terms(was.amount, priceOf(was.price))],
          ["Changed to", terms(amount, price)],
          [
            buy ? "Buy" : "Receive",
            `at least ${num(gets)} ${buy ? token : "SILT"} if it all fills`,
          ],
          ...(more > 0n
            ? [["Added from your balance", `${num(more, "up")} ${unit}`] as [string, string]]
            : more < 0n
              ? [["Back to your balance", `${num(-more)} ${unit}`] as [string, string]]
              : []),
        ],
        [
          "It can trade at once at the new price, like a new order.",
          "The new amount replaces what is left of the order. If some of it trades before this goes through, that much more is taken from your balance.",
          "A new price or a larger amount loses the order's place in the queue.",
        ],
        buy && more > 0n ? more : 0n
      )
    }
    case "OrderBook.cancel_offer":
      return d(
        `Cancel order #${toBig(a.offer_id)}`,
        [["Order", `#${toBig(a.offer_id)}`]],
        ["What is left of the order and its deposit come back to you."]
      )

    // ---- staking (NPoS) ----
    case "Staking.bond": {
      const v = toBig(a.value)
      return d(
        `Stake ${amt(v)} SILT`,
        [
          ["Stake", `${amt(v)} SILT`],
          ["Rewards go to", payeeText(a.payee, who)],
        ],
        [
          "Staked SILT stays in your account but can't be spent until you unstake. People who stake behind validators are never slashed and can unstake at once.",
        ],
        v
      )
    }
    case "Staking.bond_extra": {
      const v = toBig(a.max_additional)
      return d(`Add ${amt(v)} SILT to your stake`, [["Add to stake", `${amt(v)} SILT`]], [], v)
    }
    case "Staking.unbond": {
      const v = toBig(a.value)
      return d(
        `Unstake ${amt(v, "down")} SILT`,
        [["Unstake", `${amt(v, "down")} SILT`]],
        [
          `If you stake behind validators, your SILT is free at once. A validator, or an account that validated in the last ${ctx.bondingDuration ?? 28} daily reward rounds, waits ${ctx.bondingDuration ?? 28} rounds.`,
          "Unstaking during a daily reward round gives up that round's reward on the part unstaked.",
        ]
      )
    }
    case "Staking.withdraw_unbonded":
      // Only a limit on the chain's own work; nothing the user decides.
      toBig(a.num_slashing_spans)
      return d("Withdraw unstaked SILT that has finished waiting", [
        ["Withdraw", "every unlocking chunk that is due"],
      ])
    case "Staking.rebond": {
      const v = toBig(a.value)
      return d(`Stake ${amt(v, "down")} SILT again from SILT still unlocking`, [
        ["Stake again", `${amt(v, "down")} SILT`],
      ])
    }
    case "Staking.nominate": {
      const targets = (a.targets as unknown[]).map((t) => {
        const [k, v] = variant(t)
        return v === undefined ? k : `${k === "Id" ? "" : `${k}: `}${String(v)}`
      })
      const notes = [
        "Rewards are paid for each daily reward round (24 hours) through the validators you stake behind.",
      ]
      if (targets.length > MAX_NOMINATIONS)
        notes.push(`The chain allows at most ${MAX_NOMINATIONS} validators; this will fail.`)
      return d(
        `Stake behind ${targets.length} validator${targets.length === 1 ? "" : "s"}`,
        targets.map(
          (t, i) =>
            [i ? "" : targets.length > 1 ? "Validators" : "Validator", validator(t)] as [
              string,
              string,
            ]
        ),
        notes
      )
    }
    case "Utility.batch_all":
      return describeBatch(a.calls, ctx) ?? unknown(call, ctx)
    case "Staking.chill":
      return d("Stop staking behind validators (or validating)", [
        ["Your SILT", "stays staked until you unstake it"],
      ])
    case "Staking.set_payee":
      return d(`Send staking rewards to ${payeeText(a.payee, who)}`, [
        ["Rewards go to", payeeText(a.payee, who)],
      ])
    case "Staking.payout_stakers":
    case "Staking.payout_stakers_by_page":
      return d(
        `Pay out daily reward round ${toBig(a.era)} for validator ${validator(a.validator_stash)}`,
        [
          ["Validator", validator(a.validator_stash)],
          ["Daily reward round", String(toBig(a.era))],
          ...(fn === "Staking.payout_stakers_by_page"
            ? [["Page", String(toBig(a.page))] as [string, string]]
            : []),
        ],
        [
          "Anyone may trigger a payout. The rewards go to the validator and the accounts that stake behind it.",
        ]
      )
    case "Staking.validate": {
      const prefs = a.prefs as { commission?: unknown; blocked?: boolean }
      if (typeof prefs?.blocked !== "boolean") throw new Error("Unreadable preferences")
      const pct = Number(toBig(prefs?.commission)) / 10_000_000
      return d(
        `Offer to validate with ${pct}% commission`,
        [
          ["Commission", `${pct}%`],
          ["New stakers", prefs?.blocked ? "blocked" : "open"],
        ],
        [
          `A validator's own stake can be slashed, and it waits ${ctx.bondingDuration ?? 28} daily reward rounds to unstake. Validators need a running node and session keys.`,
        ]
      )
    }
  }

  return unknown(call, ctx)
}

const unknown = (call: DecodedCall, ctx: DescribeContext = {}): Description => ({
  title: `${call.call_module}.${call.call_function} (not recognised)`,
  lines: call.call_args.map((x) => [x.name, ctx.exact ? jsonOf(x.value) : short(x.value)]),
  notes: ["Silt Wallet doesn't know this call, so it won't sign it."],
  spendSilt: 0n,
  known: false,
})

/**
 * Most payouts in one transaction. The chain counts each at its largest size, of the 1,625 ms a
 * transaction may use: about 271 ms on spec 504, about 591 ms on 506, where three never fit
 * (audits PB-M1, WB-4). Two fit on both, and on the launch runtime (spec 507), where three are
 * refused too. Two is at the edge: never raise it, and rerun rehearsal/limits436.ts on the new
 * runtime before a release whenever payout weight or block limits change.
 */
export const MAX_PAYOUTS = 2
const PAYOUT = /^Staking\.payout_stakers(_by_page)?$/

/**
 * The only batches Silt Wallet signs (one signature instead of two; W7 reviews this function):
 *   bond, then nominate          stake
 *   chill, then unbond           unstake everything
 *   2 payouts                    pay out rewards
 * Anything else, in any other order or with any other call inside, returns undefined and is
 * refused. No batch may hold another batch. Every inner call is described in full by
 * describeCall, and nothing from it is dropped, so the review shows each step.
 * `batch_all` is all or nothing on chain: if one step fails, none of them happen.
 */
function describeBatch(calls: unknown, ctx: DescribeContext): Description | undefined {
  if (!Array.isArray(calls)) return undefined
  const inner = calls as DecodedCall[]
  const names = inner.map((c) => `${c?.call_module}.${c?.call_function}`)
  const shape = names.join(" ")
  const payouts =
    names.length >= 2 && names.length <= MAX_PAYOUTS && names.every((n) => PAYOUT.test(n))
  if (
    shape !== "Staking.bond Staking.nominate" &&
    shape !== "Staking.chill Staking.unbond" &&
    !payouts
  )
    return undefined
  const steps = inner.map((c) => describeCall(c, ctx))
  if (steps.some((s) => !s.known)) return undefined
  return {
    title: payouts
      ? `Pay out ${steps.length} staking rewards`
      : `${steps[0].title}, then ${steps[1].title[0].toLowerCase()}${steps[1].title.slice(1)}`,
    lines: steps.flatMap((s, i) => [[`Step ${i + 1}`, s.title] as [string, string], ...s.lines]),
    notes: [
      "One signature covers every step. If one fails, none of them happen.",
      ...new Set(steps.flatMap((s) => s.notes)),
    ],
    spendSilt: steps.reduce((sum, s) => sum + s.spendSilt, 0n),
    known: true,
  }
}

function payeeText(payee: unknown, who: (a: unknown) => string) {
  const [k, v] = variant(payee)
  if (k === "Staked") return "your stake"
  if (k === "Stash") return "this account, as free SILT"
  if (k === "Account") return who(v)
  if (k === "None") return "nobody (rewards are not paid)"
  return k
}

const jsonOf = (v: unknown) =>
  JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)) ?? ""
const short = (v: unknown) => {
  const s = jsonOf(v)
  return s.length > 120 ? `${s.slice(0, 117)}…` : s
}
