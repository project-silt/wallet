// SPDX-License-Identifier: GPL-3.0-or-later
// "At my price" (4.4.3, Lee): the prices a tap puts in the price field, the words for a market
// with nothing in it yet, and why Review is off, so the button is never grey without a reason.
import type { Book, Price } from "@ui/silt/chain/reads"
import { bookPrice } from "@ui/silt/chain/units"
import type { OrderCheck } from "./swap-order"

export type PriceChip = { kind: "bid" | "ask" | "last"; price: Price; text: string }

/** Highest buy offer, lowest sell offer and last trade: only those that exist, each with the exact book price. */
export function priceChips(book: Book | undefined, last: Price | null | undefined): PriceChip[] {
  const chips: PriceChip[] = []
  const add = (kind: PriceChip["kind"], price: Price | null | undefined) => {
    if (price?.n && price.d) chips.push({ kind, price, text: bookPrice(price) })
  }
  add("bid", book?.bids[0]?.price)
  add("ask", book?.asks[0]?.price)
  add("last", last)
  return chips
}

/** Nobody has traded and nobody is waiting: any price is a first price. */
export const emptyMarket = (book: Book | undefined, last: Price | null | undefined) =>
  !!book && last === null && !book.bids.length && !book.asks.length

export type NoReview =
  | "account"
  | "token"
  | "amount"
  | "price"
  | "badPrice"
  | "tooMuch"
  | "tooSmall"
  | "unreadable"
  | "nothingNow"
  | "confirmPrice"
  | "reading"

/** Why Review is off, first reason first; undefined when it is on. */
export function whyNoReview(o: {
  fromAddress: string | null | undefined
  /** both tokens are chosen */
  pair: boolean
  amount: bigint | null | undefined
  isLimit: boolean
  /** undefined: nothing typed; null: not a price */
  limit: Price | null | undefined
  anyPrice: boolean
  unreadable: boolean
  check: Pick<
    OrderCheck,
    "canReview" | "tooMuch" | "tooSmall" | "fillsTooLittle" | "far" | "now" | "outlook"
  >
}): NoReview | undefined {
  const { check } = o
  if (check.canReview && o.fromAddress) return undefined
  if (!o.fromAddress) return "account"
  if (!o.pair) return "token"
  if (o.unreadable) return "unreadable"
  if (!o.amount) return "amount"
  if (o.isLimit && o.limit === undefined) return "price"
  if (o.isLimit && o.limit === null) return "badPrice"
  if (check.tooMuch) return "tooMuch"
  if (check.tooSmall || check.fillsTooLittle) return "tooSmall"
  if (!o.isLimit && check.now && !check.now.used) return "nothingNow"
  if (check.far && !o.anyPrice) return "confirmPrice"
  return "reading"
}
