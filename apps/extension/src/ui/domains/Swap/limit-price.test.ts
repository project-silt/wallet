// SPDX-License-Identifier: GPL-3.0-or-later
// 4.4.3 "At my price": the tap-to-fill prices, the empty-market words and why Review is off.
import { expect, test } from "vitest"
import { emptyMarket, priceChips, whyNoReview } from "./limit-price"

const S = 1_000_000_000n
const level = (n: number, d = 100) => ({ price: { n, d }, amount: S, offers: 1 })
const book = { bids: [level(24), level(20)], asks: [level(26), level(30)] }

test("chips: best bid, best ask, last trade, each with the book's exact price", () => {
  expect(priceChips(book, { n: 1, d: 4 })).toEqual([
    { kind: "bid", price: { n: 24, d: 100 }, text: "0.24" },
    { kind: "ask", price: { n: 26, d: 100 }, text: "0.26" },
    { kind: "last", price: { n: 1, d: 4 }, text: "0.25" },
  ])
})

test("chips: only the ones that exist", () => {
  expect(priceChips({ bids: [], asks: [level(26)] }, null).map((c) => c.kind)).toEqual(["ask"])
  expect(priceChips({ bids: [], asks: [] }, { n: 3, d: 10 }).map((c) => c.kind)).toEqual(["last"])
  expect(priceChips({ bids: [], asks: [] }, null)).toEqual([])
  expect(priceChips(undefined, undefined)).toEqual([])
})

test("chips keep every digit of the book's price", () => {
  expect(priceChips({ bids: [level(123456789, 1_000_000_000)], asks: [] }, null)[0].text).toBe(
    "0.123456789"
  )
})

test("an empty market: no trades and no orders, and only once it has been read", () => {
  expect(emptyMarket({ bids: [], asks: [] }, null)).toBe(true)
  expect(emptyMarket({ bids: [], asks: [] }, { n: 1, d: 4 })).toBe(false)
  expect(emptyMarket({ bids: [level(1)], asks: [] }, null)).toBe(false)
  expect(emptyMarket(undefined, null)).toBe(false)
  expect(emptyMarket({ bids: [], asks: [] }, undefined)).toBe(false)
})

const ready = {
  canReview: true,
  tooMuch: false,
  tooSmall: false,
  fillsTooLittle: false,
  far: false,
  now: undefined,
  outlook: undefined,
}
const base = {
  fromAddress: "5Abc",
  pair: true,
  amount: S,
  isLimit: true,
  limit: { n: 1, d: 4 },
  anyPrice: false,
  unreadable: false,
}
const off = { ...ready, canReview: false }

test("Review on: no reason", () => {
  expect(whyNoReview({ ...base, check: ready })).toBeUndefined()
})

test("Review off always has a reason, first one first", () => {
  expect(whyNoReview({ ...base, fromAddress: null, check: off })).toBe("account")
  expect(whyNoReview({ ...base, pair: false, amount: null, check: off })).toBe("token")
  expect(whyNoReview({ ...base, amount: null, limit: undefined, check: off })).toBe("amount")
  expect(whyNoReview({ ...base, limit: undefined, check: off })).toBe("price")
  expect(whyNoReview({ ...base, limit: null, check: off })).toBe("badPrice")
  expect(whyNoReview({ ...base, check: { ...off, tooMuch: true } })).toBe("tooMuch")
  expect(whyNoReview({ ...base, check: { ...off, tooSmall: true } })).toBe("tooSmall")
  expect(whyNoReview({ ...base, check: { ...off, fillsTooLittle: true } })).toBe("tooSmall")
  expect(whyNoReview({ ...base, check: { ...off, far: true } })).toBe("confirmPrice")
  expect(whyNoReview({ ...base, unreadable: true, check: off })).toBe("unreadable")
  expect(whyNoReview({ ...base, check: off })).toBe("reading")
})

test("now, best price: an empty side says nobody is trading", () => {
  const now = { used: 0n } as never
  expect(whyNoReview({ ...base, isLimit: false, limit: undefined, check: { ...off, now } })).toBe(
    "nothingNow"
  )
})
