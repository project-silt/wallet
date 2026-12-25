// SPDX-License-Identifier: GPL-3.0-or-later
// What an order does on the book as it stands, for orders the wallet didn't size itself: a website
// chooses its own amount and price. It reads the DECODED call, never what the site says about it.

import type { DecodedCall } from "../../silt/chain/describe"
import { estimate, MAX_SLIP_PERCENT } from "../../silt/chain/estimate"
import type { Level, Offer, Price } from "../../silt/chain/reads"
import { fractionToNumber, toBig } from "../../silt/chain/units"
import {
  isDearer,
  type Market,
  ownInTheWay,
  readPrice,
  readSide,
  type Side,
  variantName,
  withoutOwn,
} from "./swap-order"

/** Levels per side that silt/chain/reads.ts asks the chain for. */
const BOOK_DEPTH = 12
/** Offers one call can meet (the pallet's MaxCrossingsPerCall). */
const MAX_CROSSINGS = 32

const BATCHES = new Set(["batch", "batch_all", "force_batch"])

export type SiteOrder = {
  netuid: number
  side: Side
  amount: bigint
  price: Price
  /** it asked for "Cancel": the site probably meant to leave nothing waiting */
  nowOnly: boolean
  /** another order in the same request uses the same market */
  sharesBook: boolean
}

/**
 * Every order a call places or changes, also inside batches, in order. Undefined stands for one
 * that can't be read, or for a batch whose calls can't: the review must say so. Never throws.
 * `offer` is the order an update_offer changes: the call itself names no side and no subnet, and
 * the chain matches a changed order against the book like a new one (audit WB-5).
 */
export function ordersIn(call: DecodedCall, offer?: Offer): (SiteOrder | undefined)[] {
  const out: (SiteOrder | undefined)[] = []
  const walk = (c: DecodedCall) => {
    const arg = (name: string) => c.call_args.find((a) => a.name === name)?.value
    if (c.call_module === "OrderBook" && c.call_function === "place_offer") {
      const rest = variantName(arg("on_limit"))
      if (!rest) throw new Error("The wallet can't read what happens to the rest of an order")
      out.push({
        netuid: Number(toBig(arg("netuid"))),
        side: readSide(arg("side")),
        amount: toBig(arg("amount")),
        price: readPrice(arg("price")),
        nowOnly: rest === "Cancel",
        sharesBook: false,
      })
    } else if (c.call_module === "OrderBook" && c.call_function === "update_offer") {
      const amount = toBig(arg("new_amount"))
      if (amount === 0n) return // a cancel
      if (!offer || offer.id !== toBig(arg("offer_id")))
        throw new Error("The wallet can't read the order that changes")
      out.push({
        netuid: offer.netuid,
        side: readSide(offer.side),
        amount,
        price: readPrice(arg("new_price")),
        nowOnly: false,
        sharesBook: false,
      })
    } else if (c.call_module === "Utility" && BATCHES.has(c.call_function)) {
      const calls = arg("calls")
      if (!Array.isArray(calls)) throw new Error("The wallet can't read the calls of a batch")
      for (const inner of calls) tryWalk(inner as DecodedCall)
    }
  }
  const tryWalk = (c: DecodedCall) => {
    try {
      walk(c)
    } catch {
      out.push(undefined)
    }
  }
  tryWalk(call)
  return out.map(
    (o) => o && { ...o, sharesBook: out.filter((x) => x?.netuid === o.netuid).length > 1 }
  )
}

export type Outlook = {
  /** in the order's own unit: SILT for a buy, alpha for a sell */
  trades: bigint
  waits: bigint
  /** the visible book ends before the limit price: `trades` is the least, `waits` the most */
  atLeast: boolean
  /** it meets more offers than one call takes, so less may trade */
  manyOffers: boolean
  /** the limit price is worse than the best one by more than Swap's cap, as a share of it */
  pastBest?: { by: number; best: Price }
  /** and than the last trade */
  pastLast?: { by: number; last: Price }
  /** own offers on the other side: the chain cancels those the order reaches */
  cancels: Offer[]
}

/** Undefined when the order or the market can't be read. Never throws: a review renders it. */
export function orderOutlook(o: SiteOrder | undefined, market: Market): Outlook | undefined {
  try {
    return o && outlookOf(o, market)
  } catch {
    return undefined
  }
}

function outlookOf(o: SiteOrder, market: Market): Outlook | undefined {
  if (!o.price?.n || !o.price.d || o.amount <= 0n) return undefined
  const reached = (l: Level) =>
    o.side === "Buy" ? !isDearer(l.price, o.price) : !isDearer(o.price, l.price)
  const sideOf = (b: Market["book"]) => (o.side === "Buy" ? b.asks : b.bids)

  const all = sideOf(market.book)
  const others = sideOf(withoutOwn(market.book, market.own, o.netuid))
  const levels = others.filter(reached)
  const trades = estimate({ asks: levels, bids: levels }, o.side, o.amount, true)?.used ?? 0n
  const left = o.amount - trades
  // What can't buy or sell one grain at its own price is given back at once, not left waiting.
  const worth =
    o.side === "Buy"
      ? (left * BigInt(o.price.d)) / BigInt(o.price.n)
      : (left * BigInt(o.price.n)) / BigInt(o.price.d)
  const waits = worth > 0n ? left : 0n

  const cancels = ownInTheWay(market.own, o.netuid, o.side, o.price)
  let met = cancels.length
  let toFill = trades
  for (const l of levels) {
    if (toFill <= 0n) break
    const [n, d] = [BigInt(l.price.n), BigInt(l.price.d)]
    met += l.offers
    toFill -= o.side === "Buy" ? (l.amount * n) / d : (l.amount * d) / n
  }

  // The same rule as Swap's cap: worse by more than 5%, on exact numbers.
  const worseThan = (p: Price | null | undefined) => {
    if (!p?.n || !p.d) return undefined
    const here = BigInt(o.price.n) * BigInt(p.d) * 100n
    const from = BigInt(p.n) * BigInt(o.price.d)
    const past =
      o.side === "Buy"
        ? here > from * BigInt(100 + MAX_SLIP_PERCENT)
        : here < from * BigInt(100 - MAX_SLIP_PERCENT)
    if (!past) return undefined
    return Math.abs(fractionToNumber(o.price) / fractionToNumber(p) - 1)
  }
  const best = others[0]?.price
  const byBest = worseThan(best)
  const byLast = worseThan(market.last)

  return {
    trades,
    waits,
    atLeast: waits > 0n && all.length >= BOOK_DEPTH && all.every(reached),
    manyOffers: met > MAX_CROSSINGS,
    pastBest: byBest !== undefined ? { by: byBest, best } : undefined,
    pastLast: byLast !== undefined && market.last ? { by: byLast, last: market.last } : undefined,
    cancels,
  }
}
