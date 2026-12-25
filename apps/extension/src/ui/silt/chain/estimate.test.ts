// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, test } from "vitest"
import { estimate, spread, versusLast } from "./estimate"

const G = 1_000_000_000n
const level = (n: number, d: number, amount: bigint) => ({ price: { n, d }, amount, offers: 1 })
const book = {
  asks: [level(1, 2, 10n * G), level(1, 1, 5n * G)],
  bids: [level(2, 5, 4n * G), level(1, 5, 1n * G)],
}

describe("estimate", () => {
  test("a buy spends SILT up the asks", () => {
    // 10 alpha at 0.5 takes 5 SILT, the next 2 SILT buy 2 alpha at 1
    const e = estimate(book, "Buy", 7n * G, true)
    expect(e).toMatchObject({ used: 7n * G, gets: 12n * G, limit: { n: 1, d: 1 }, filled: true })
    expect(e?.impact).toBeCloseTo(7 / 12 / 0.5 - 1)
  })
  test("a sell gives alpha down the bids", () => {
    // 4 SILT at 0.4 takes 10 alpha, 1 alpha more at 0.2
    expect(estimate(book, "Sell", 11n * G, true)).toMatchObject({
      used: 11n * G,
      gets: 4n * G + G / 5n,
      limit: { n: 1, d: 5 },
      filled: true,
    })
  })
  test("a book too thin fills in part", () => {
    expect(estimate(book, "Buy", 100n * G, true)).toMatchObject({
      used: 10n * G,
      gets: 15n * G,
      filled: false,
    })
    expect(estimate({ asks: [], bids: [] }, "Buy", G)).toBeUndefined()
    expect(estimate(book, "Buy", 0n)).toBeUndefined()
  })
  test("a now order stops 5% past the best price (audit TR-M1)", () => {
    // 10 alpha at 0.5, then 1,000 at 50: 50 SILT must not buy 0.9 alpha for 45 SILT.
    const trap = { asks: [level(1, 2, 10n * G), level(50, 1, 1000n * G)], bids: [] }
    expect(estimate(trap, "Buy", 50n * G)).toEqual({
      used: 5n * G,
      gets: 10n * G,
      limit: { n: 1, d: 2 },
      filled: false,
      impact: 0,
    })
    // Only when the user asks for any price.
    expect(estimate(trap, "Buy", 50n * G, true)).toMatchObject({
      limit: { n: 50, d: 1 },
      filled: true,
    })
    // The cap itself is allowed, just past it isn't, on both sides.
    const edge = (n: number) => [level(100, 100, G), level(n, 100, G)]
    expect(estimate({ asks: edge(105), bids: [] }, "Buy", 2n * G)?.limit.n).toBe(105)
    expect(estimate({ asks: edge(106), bids: [] }, "Buy", 2n * G)?.limit.n).toBe(100)
    expect(estimate({ asks: [], bids: edge(95) }, "Sell", 2n * G)?.limit.n).toBe(95)
    expect(estimate({ asks: [], bids: edge(94) }, "Sell", 2n * G)?.limit.n).toBe(100)
  })
  test("a lone bad offer is far from the last trade (audit TR-M2)", () => {
    const lone = estimate({ asks: [level(50, 1, G)], bids: [] }, "Buy", 50n * G)!
    expect(lone.impact).toBe(0)
    expect(versusLast(lone, "Buy", { n: 1, d: 2 })).toBeCloseTo(99)
    expect(versusLast(lone, "Buy", { n: 100, d: 1 })).toBeCloseTo(-0.5)
    expect(versusLast(lone, "Buy", null)).toBeUndefined()
    const sell = estimate({ asks: [], bids: [level(1, 10, G)] }, "Sell", G)!
    expect(versusLast(sell, "Sell", { n: 1, d: 2 })).toBeCloseTo(0.8)
    expect(versusLast(sell, "Sell", { n: 1, d: 20 })).toBeCloseTo(-1)
  })
  test("spread", () => {
    expect(spread(book)).toBeCloseTo(0.1 / 0.45)
    expect(spread({ asks: book.asks, bids: [] })).toBeUndefined()
  })
})
