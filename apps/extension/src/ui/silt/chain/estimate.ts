// SPDX-License-Identifier: GPL-3.0-or-later
// What an order would get from the book as it stands: an estimate, not a promise.
import type { Book, Level, Price } from "./reads"

export type Estimate = {
  /** filled from the visible book: SILT spent or alpha sold, in grains */
  used: bigint
  /** alpha bought or SILT received, in grains */
  gets: bigint
  /** the worst price reached: the limit that fills it */
  limit: Price
  /** the visible book (within the price cap, if there is one) fills the whole amount */
  filled: boolean
  /** how much worse the average price is than the best one, as a share of the best */
  impact: number
}

/** A "now" order reaches at most this far past the best price, unless the user asks for more. */
export const MAX_SLIP_PERCENT = 5

/** Whether `price` is within the cap of the best one: at most 5% dearer, or 5% cheaper to sell. */
const withinCap = (price: Price, best: Price, side: "Buy" | "Sell") => {
  const here = BigInt(price.n) * BigInt(best.d) * 100n
  const top = BigInt(best.n) * BigInt(price.d)
  return side === "Buy"
    ? here <= top * BigInt(100 + MAX_SLIP_PERCENT)
    : here >= top * BigInt(100 - MAX_SLIP_PERCENT)
}

/**
 * Walk the opposite side of the book, best price first. Buying spends SILT on asks (which hold
 * alpha); selling gives alpha to bids (which hold SILT). Amounts round down, as the chain does.
 * It stops at the price cap (audit TR-M1) unless `anyPrice` is set.
 */
export function estimate(
  book: Book | undefined,
  side: "Buy" | "Sell",
  amount: bigint,
  anyPrice = false
): Estimate | undefined {
  const levels = side === "Buy" ? book?.asks : book?.bids
  if (!levels?.length || amount <= 0n) return undefined
  let left = amount
  let gets = 0n
  let limit = levels[0].price
  for (const l of levels) {
    const n = BigInt(l.price.n)
    const d = BigInt(l.price.d)
    if (!n || !d) continue
    if (!anyPrice && !withinCap(l.price, levels[0].price, side)) break
    const capacity = side === "Buy" ? (l.amount * n) / d : (l.amount * d) / n
    const take = left < capacity ? left : capacity
    gets += side === "Buy" ? (take * d) / n : (take * n) / d
    left -= take
    limit = l.price
    if (left === 0n) break
  }
  const used = amount - left
  const best = levels[0].price.n / levels[0].price.d
  const average = side === "Buy" ? Number(used) / Number(gets) : Number(gets) / Number(used)
  const impact = used > 0n && gets > 0n ? Math.abs(average - best) / best : 0
  return { used, gets, limit, filled: left === 0n, impact }
}

/**
 * How much worse the order's average price is than the last trade, as a share of it (below 0:
 * better). The best offer alone can't show this: a lone offer at any price is "the best"
 * (audit TR-M2). Undefined when there is no trade to compare with.
 */
export function versusLast(
  e: Estimate,
  side: "Buy" | "Sell",
  last: Price | null | undefined
): number | undefined {
  if (!last?.n || !last.d || e.used <= 0n || e.gets <= 0n) return undefined
  const average = side === "Buy" ? Number(e.used) / Number(e.gets) : Number(e.gets) / Number(e.used)
  const change = average / (last.n / last.d) - 1
  return side === "Buy" ? change : -change
}

/** The gap between the best sell and buy offers, as a share of the middle price. */
export function spread(book: Book | undefined): number | undefined {
  const value = (l: Level | undefined) => (l?.price.d ? l.price.n / l.price.d : undefined)
  const ask = value(book?.asks[0])
  const bid = value(book?.bids[0])
  return ask && bid ? (ask - bid) / ((ask + bid) / 2) : undefined
}
