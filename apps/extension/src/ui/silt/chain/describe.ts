// SPDX-License-Identifier: GPL-3.0-or-later
// Plain-word previews (plan task D7). The review screen decodes the exact call bytes it is about
// to sign and describes them here, so what the user approves is what the chain receives,
// whichever screen or site asked for it. A call this file can't describe is not signed.
import { formatAmount, toBig } from "./units"

/** A call as bittensor-core's `Runtime.decodeCall` returns it. */
export type DecodedCall = {
  call_module: string
  call_function: string
  call_args: { name: string; type: string; value: unknown }[]
}

export type DescribeContext = {
  /** ticker for a subnet's alpha, e.g. "ALPHA-12" or a custom symbol */
  symbol?: (netuid: number) => string
  /** a saved or own account name for an address */
  nameOf?: (address: string) => string | undefined
  /** the account that signs */
  signer?: string
  /** current subnet registration burn, in grains of SILT */
  registrationBurn?: bigint
  /** the order book's refundable offer deposit, in grains of SILT */
  offerDeposit?: bigint
  /** eras a validator waits to unstake (28 on mainnet) */
  bondingDuration?: number
}

export type Description = {
  /** one line, e.g. "Place buy order: 120 ALPHA-12 at 0.05 SILT each, max 6 SILT" */
  title: string
  lines: [string, string][]
  /** consequences the user should read: locks, forfeits, permanence */
  notes: string[]
  /** most SILT this call can take from the account's free balance, fee not included */
  spendSilt: bigint
  /** false: the wallet doesn't understand this call and must not sign it */
  known: boolean
}

const silt = (g: bigint) => `${formatAmount(g, 9)} SILT`
const MAX_NOMINATIONS = 16

/** Price as a short decimal: n/d SILT per alpha. */
export function priceText(p: { n: number; d: number }): string {
  if (!p?.d) return "?"
  const v = p.n / p.d
  if (Number.isInteger(v)) return String(v)
  const t = v >= 1 ? v.toFixed(6) : v.toPrecision(6)
  return t.includes(".") ? t.replace(/0+$/, "").replace(/\.$/, "") : t
}

const variant = (v: unknown): [string, unknown] => {
  if (typeof v === "string") return [v, undefined]
  if (v && typeof v === "object") {
    const [k] = Object.keys(v)
    return [k, (v as Record<string, unknown>)[k]]
  }
  return [String(v), undefined]
}

const percentOf = (v: unknown) => Number(toBig(v))

/**
 * Describe a decoded call in plain words. Unknown calls come back with `known: false` and the
 * raw pallet, function and arguments, so the review can show them and refuse to sign.
 */
export function describeCall(call: DecodedCall, ctx: DescribeContext = {}): Description {
  const a = Object.fromEntries(call.call_args.map((x) => [x.name, x.value]))
  const sym = (n: unknown) => ctx.symbol?.(Number(n)) ?? `ALPHA-${Number(n)}`
  const who = (address: unknown) => {
    const s = String(address)
    const name = ctx.nameOf?.(s)
    return name ? `${name} (${s})` : s
  }
  const fn = `${call.call_module}.${call.call_function}`
  const d = (
    title: string,
    lines: [string, string][],
    notes: string[] = [],
    spendSilt = 0n
  ): Description => ({ title, lines, notes, spendSilt, known: true })

  switch (fn) {
    // ---- SILT ----
    case "Balances.transfer_keep_alive":
    case "Balances.transfer_allow_death": {
      const v = toBig(a.value)
      return d(
        `Send ${silt(v)} to ${who(a.dest)}`,
        [
          ["Send", silt(v)],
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
      return d(`Send ${formatAmount(v, 9)} ${sym(a.netuid)} to ${who(a.dest_coldkey)}`, [
        ["Send", `${formatAmount(v, 9)} ${sym(a.netuid)} (free alpha, subnet ${a.netuid})`],
        ["To", who(a.dest_coldkey)],
      ])
    }
    case "SubtensorModule.stake_alpha": {
      const v = toBig(a.amount)
      return d(`Stake ${formatAmount(v, 9)} ${sym(a.netuid)} to validator ${who(a.hotkey)}`, [
        ["Stake", `${formatAmount(v, 9)} ${sym(a.netuid)} (subnet ${a.netuid})`],
        ["Validator", who(a.hotkey)],
      ])
    }
    case "SubtensorModule.unstake_alpha": {
      const v = toBig(a.amount)
      return d(`Unstake ${formatAmount(v, 9)} ${sym(a.netuid)} from validator ${who(a.hotkey)}`, [
        ["Unstake", `${formatAmount(v, 9)} ${sym(a.netuid)} (subnet ${a.netuid}), becomes free`],
        ["Validator", who(a.hotkey)],
      ])
    }
    case "SubtensorModule.register_network": {
      const burn = ctx.registrationBurn
      return d(
        "Register a new subnet",
        [
          ["Owner hotkey", who(a.hotkey)],
          ["Burn", burn !== undefined ? `${silt(burn)} (current price)` : "the current burn"],
        ],
        ["The registration burn is destroyed. It is not refunded. Subnets are permanent."],
        burn ?? 0n
      )
    }

    // ---- order book ----
    case "OrderBook.place_offer": {
      const [side] = variant(a.side)
      const [onLimit] = variant(a.on_limit)
      const amount = toBig(a.amount)
      const price = a.price as { n: number; d: number }
      const p = priceText(price)
      const deposit = ctx.offerDeposit ?? 0n
      const rest =
        onLimit === "Cancel"
          ? "Anything not filled at once is cancelled and refunded."
          : `Anything not filled rests on the book until filled or cancelled${deposit ? `, with a refundable ${silt(deposit)} deposit` : ""}.`
      if (side === "Buy") {
        const alpha = price?.n ? (amount * BigInt(price.d)) / BigInt(price.n) : 0n
        return d(
          `Place buy order: ${formatAmount(alpha, 4)} ${sym(a.netuid)} at ${p} SILT each, max ${silt(amount)}`,
          [
            ["Buy", `up to ${formatAmount(alpha, 9)} ${sym(a.netuid)} (subnet ${a.netuid})`],
            ["Limit price", `${p} SILT per ${sym(a.netuid)} or better`],
            ["Spend at most", silt(amount)],
            [
              "Bought alpha goes",
              a.stake_to
                ? `staked to ${who(a.stake_to)}`
                : "to your auto-stake validator, or free alpha",
            ],
          ],
          [rest],
          amount + deposit
        )
      }
      const silted = price?.d ? (amount * BigInt(price.n)) / BigInt(price.d) : 0n
      return d(
        `Place sell order: ${formatAmount(amount, 4)} ${sym(a.netuid)} at ${p} SILT each, min ${silt(silted)}`,
        [
          ["Sell", `${formatAmount(amount, 9)} ${sym(a.netuid)} (subnet ${a.netuid})`],
          ["Limit price", `${p} SILT per ${sym(a.netuid)} or better`],
          ["Receive at least", silt(silted)],
          [
            "Alpha comes from",
            a.from_hotkey ? `your stake with ${who(a.from_hotkey)}` : "your free alpha",
          ],
        ],
        [rest],
        deposit
      )
    }
    case "OrderBook.update_offer": {
      const amount = toBig(a.new_amount)
      if (amount === 0n)
        return d(
          `Cancel order #${a.offer_id}`,
          [["Order", `#${a.offer_id}`]],
          ["What is left of the order and its deposit come back to you."]
        )
      const price = a.new_price as { n: number; d: number }
      return d(
        `Change order #${a.offer_id} to ${formatAmount(amount, 4)} at ${priceText(price)} SILT each`,
        [
          ["Order", `#${a.offer_id}`],
          ["New amount", `${formatAmount(amount, 9)} (SILT for a buy, alpha for a sell)`],
          ["New limit price", `${priceText(price)} SILT per alpha`],
        ],
        [
          "A buy's escrow is topped up or partly refunded to the new amount. A new price or a larger amount loses the order's place in the queue.",
        ],
        amount
      )
    }
    case "OrderBook.cancel_offer":
      return d(
        `Cancel order #${a.offer_id}`,
        [["Order", `#${a.offer_id}`]],
        ["What is left of the order and its deposit come back to you."]
      )

    // ---- staking (NPoS) ----
    case "Staking.bond": {
      const v = toBig(a.value)
      return d(
        `Stake ${silt(v)} for nominating`,
        [
          ["Bond", silt(v)],
          ["Rewards go", payeeText(a.payee, who)],
        ],
        [
          "Bonded SILT stays in your account but can't be spent until you unstake. Nominators are never slashed and can unstake at once.",
        ],
        v
      )
    }
    case "Staking.bond_extra": {
      const v = toBig(a.max_additional)
      return d(`Add ${silt(v)} to your stake`, [["Add to bond", silt(v)]], [], v)
    }
    case "Staking.unbond": {
      const v = toBig(a.value)
      return d(
        `Unstake ${silt(v)}`,
        [["Unstake", silt(v)]],
        [
          `A nominator's SILT is free at once. A validator, or an account that validated in the last ${ctx.bondingDuration ?? 28} eras, waits ${ctx.bondingDuration ?? 28} eras.`,
          "Unstaking during an era gives up this era's reward on the part unstaked.",
        ]
      )
    }
    case "Staking.withdraw_unbonded":
      return d("Withdraw unstaked SILT that has finished waiting", [
        ["Withdraw", "every unlocking chunk that is due"],
      ])
    case "Staking.rebond": {
      const v = toBig(a.value)
      return d(`Stake ${silt(v)} again from SILT still unlocking`, [["Rebond", silt(v)]])
    }
    case "Staking.nominate": {
      const targets = (a.targets as unknown[]).map((t) => {
        const [k, v] = variant(t)
        return v === undefined ? k : `${k === "Id" ? "" : `${k}: `}${String(v)}`
      })
      const notes = ["Rewards are paid per era (24 hours) to the validators you back."]
      if (targets.length > MAX_NOMINATIONS)
        notes.push(`The chain allows at most ${MAX_NOMINATIONS} validators; this will fail.`)
      return d(
        `Nominate ${targets.length} validator${targets.length === 1 ? "" : "s"}`,
        targets.map((t, i) => [i === 0 ? "Validators" : "", who(t)] as [string, string]),
        notes
      )
    }
    case "Staking.chill":
      return d("Stop nominating (or validating)", [["Bond", "stays bonded; unstake separately"]])
    case "Staking.set_payee":
      return d(`Send staking rewards to ${payeeText(a.payee, who)}`, [
        ["Rewards go", payeeText(a.payee, who)],
      ])
    case "Staking.payout_stakers":
    case "Staking.payout_stakers_by_page":
      return d(
        `Pay out era ${a.era} rewards for validator ${who(a.validator_stash)}`,
        [
          ["Validator", who(a.validator_stash)],
          ["Era", String(a.era)],
          ...(a.page !== undefined ? [["Page", String(a.page)] as [string, string]] : []),
        ],
        ["Anyone may trigger a payout. The rewards go to the validator and its nominators."]
      )
    case "Staking.validate": {
      const prefs = a.prefs as { commission?: unknown; blocked?: boolean }
      const pct = Number(toBig(prefs?.commission)) / 10_000_000
      return d(
        `Offer to validate with ${pct}% commission`,
        [
          ["Commission", `${pct}%`],
          ["New nominations", prefs?.blocked ? "blocked" : "open"],
        ],
        [
          `A validator's own stake can be slashed, and it waits ${ctx.bondingDuration ?? 28} eras to unstake. Validators need a running node and session keys.`,
        ]
      )
    }

    // ---- auto-buy ----
    case "AutoBuy.set_plan": {
      const plan = (a.plan as [unknown, unknown][]) ?? []
      if (!plan.length)
        return d(
          "Turn off auto-buy",
          [["Plan", "none"]],
          ["From the next payout, all staking rewards are paid in SILT."]
        )
      const total = plan.reduce((s, [, p]) => s + percentOf(p), 0)
      return d(
        `Auto-buy: ${plan.map(([n, p]) => `${percentOf(p)}% ${sym(n)}`).join(", ")}`,
        plan.map(
          ([n, p], i) =>
            [i === 0 ? "Buy with rewards" : "", `${percentOf(p)}% → ${sym(n)} (subnet ${n})`] as [
              string,
              string,
            ]
        ),
        [
          `From the next payout, ${total}% of your staking rewards buy alpha on the order book, pooled with other stakers and spread over 6 hours, never above 5% over the day's average price. The rest is paid in SILT.`,
        ]
      )
    }
  }

  return {
    title: `${fn} (not recognised)`,
    lines: call.call_args.map((x) => [x.name, short(x.value)]),
    notes: ["Silt Wallet doesn't know this call, so it won't sign it."],
    spendSilt: 0n,
    known: false,
  }
}

function payeeText(payee: unknown, who: (a: unknown) => string) {
  const [k, v] = variant(payee)
  if (k === "Staked") return "added to your stake"
  if (k === "Stash") return "this account, as free SILT"
  if (k === "Account") return who(v)
  if (k === "None") return "nobody (rewards are not paid)"
  return k
}

const short = (v: unknown) => {
  const s = JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)) ?? ""
  return s.length > 120 ? `${s.slice(0, 117)}…` : s
}
