// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from "vitest"
import type { Offer } from "../../silt/chain/reads"
import {
  checkOrder,
  type OrderInput,
  orderDraft,
  readMarket,
  readResult,
  recheckOrder,
  spendableSilt,
  stakeSold,
} from "./swap-order"

const S = 1_000_000_000n
const price = (n: number) => ({ n, d: 100 })
const asks = [
  { price: price(100), amount: 10n * S, offers: 1 },
  { price: price(104), amount: 10n * S, offers: 1 },
  { price: price(120), amount: 10n * S, offers: 1 },
]
const order = (o: Partial<OrderInput>): OrderInput => ({
  netuid: 2,
  side: "Buy",
  amount: S,
  isLimit: false,
  limit: undefined,
  anyPrice: false,
  book: { asks, bids: [] },
  own: [],
  last: price(100),
  available: 100n * S,
  rules: { offerDeposit: S / 10n, minOffer: S / 100n, maxOffers: 10 },
  unreadable: false,
  ...o,
})

test("a small order at the best price can be reviewed", () => {
  const c = checkOrder(order({}))
  expect(c.canReview).toBe(true)
  expect(c.gets).toBe(S)
  expect(c.askAnyPrice).toBe(false)
})

test("a large order stops at 5% past the best price unless the box is ticked", () => {
  const c = checkOrder(order({ amount: 30n * S }))
  expect(c.orderPrice).toEqual(price(104))
  expect([c.capped, c.askAnyPrice, c.canReview]).toEqual([true, true, true])
  const any = checkOrder(order({ amount: 30n * S, anyPrice: true }))
  expect(any.orderPrice).toEqual(price(120))
  expect(any.askAnyPrice).toBe(true)
})

// ---- TR-3: a trade now signs what the book fills, never what was typed ----
const thin = {
  asks: [
    { price: { n: 1, d: 1 }, amount: S, offers: 1 },
    { price: { n: 100, d: 1 }, amount: S, offers: 1 },
  ],
  bids: [
    { price: { n: 100, d: 1 }, amount: 100n * S, offers: 1 },
    { price: { n: 1, d: 1 }, amount: S, offers: 1 },
  ],
}
const huge = (o: Partial<OrderInput>) =>
  order({ amount: 1000n * S, available: 5000n * S, book: thin, last: null, ...o })
const draftOf = (o: OrderInput) => {
  const { trades, orderPrice } = checkOrder(o)
  if (!trades || !orderPrice) throw new Error("no order")
  return orderDraft({
    address: "a",
    netuid: 2,
    symbol: "A",
    side: o.side,
    isLimit: o.isLimit,
    trades,
    price: orderPrice,
    stakeTo: "",
    fromHotkey: "",
    deposit: 0n,
  })
}

test.each([
  ["Buy", false, 1n, 999n, { n: 1, d: 1 }],
  ["Buy", true, 101n, 899n, { n: 100, d: 1 }],
  ["Sell", false, 1n, 999n, { n: 100, d: 1 }],
  ["Sell", true, 2n, 998n, { n: 1, d: 1 }],
] as const)("%s 1,000 on a thin book, any price %s", (side, anyPrice, trades, stays, limit) => {
  const o = huge({ side, anyPrice })
  const c = checkOrder(o)
  expect([c.trades, c.stays, c.orderPrice, c.canReview]).toEqual([
    trades * S,
    stays * S,
    limit,
    true,
  ])
  const draft = draftOf(o)
  expect(draft.call.params).toMatchObject({ amount: trades * S, price: limit })
  expect(draft.spendSilt).toBe(side === "Buy" ? trades * S : 0n)
  expect(draft.summary).toBe(
    `${side} A: ${trades} ${side === "Buy" ? "SILT" : "A"} at ${limit.n / limit.d} SILT each`
  )
})

test("a limit order signs the typed amount", () => {
  const o = huge({ isLimit: true, limit: { n: 2, d: 1 } })
  expect(draftOf(o).call.params).toMatchObject({ amount: 1000n * S, price: { n: 2, d: 1 } })
  expect(checkOrder(o).stays).toBe(0n)
})

test("too little that can trade now is blocked", () => {
  const rules = { offerDeposit: S / 10n, minOffer: 2n * S, maxOffers: 10 }
  const c = checkOrder(huge({ rules }))
  expect([c.tooSmall, c.fillsTooLittle, c.canReview]).toEqual([false, true, false])
  expect(checkOrder(huge({ rules, anyPrice: true })).canReview).toBe(true)
  expect(checkOrder(huge({ rules, isLimit: true, limit: price(1) })).fillsTooLittle).toBe(false)
})

test("review works from a book read at that moment", async () => {
  const o = huge({ anyPrice: true })
  const same = await recheckOrder(o, async () => ({ book: thin, own: [], last: null }))
  expect([same.changed, same.check.trades]).toEqual([false, 101n * S])
  // the cheap offer went
  const shrunk = { asks: thin.asks.slice(1), bids: [] }
  const less = await recheckOrder(o, async () => ({ book: shrunk, own: [], last: null }))
  expect([less.changed, less.check.trades, less.check.stays]).toEqual([true, 100n * S, 900n * S])
  // the same amount at a worse price
  const small = order({ last: null })
  const dearer = { asks: asks.slice(1), bids: [] }
  const worse = await recheckOrder(small, async () => ({ book: dearer, own: [], last: null }))
  expect([worse.changed, worse.check.trades, worse.check.orderPrice]).toEqual([true, S, price(104)])
  // everything went, or the price is now far from the last trade and the box isn't ticked
  const none = await recheckOrder(o, async () => ({
    book: { asks: [], bids: [] },
    own: [],
    last: null,
  }))
  expect([none.changed, none.check.canReview]).toEqual([true, false])
  const far = await recheckOrder(small, async () => ({ book: dearer, own: [], last: price(90) }))
  expect(far.check.canReview).toBe(false)
})

test("no review when the book can't be read again", async () => {
  const read = () => Promise.reject(new Error("no connection"))
  await expect(recheckOrder(huge({}), read)).rejects.toThrow("no connection")
  await expect(recheckOrder(huge({}), () => new Promise(() => {}), 10)).rejects.toThrow("No answer")
})

// ---- the chain cancels the account's own offers instead of trading with them ----
const mine = (o: Partial<Offer>): Offer => ({
  id: 9n,
  netuid: 2,
  side: "Sell",
  amount: 10n * S,
  price: price(100),
  stakeTo: null,
  ...o,
})

test("an own offer that is the best one doesn't count, nor for the 5% cap", () => {
  const c = checkOrder(order({ amount: 30n * S, own: [mine({})] }))
  // without it the best is 1.04, so the cap ends before 1.20
  expect([c.orderPrice, c.trades, c.now?.impact]).toEqual([price(104), 10_400_000_000n, 0])
  expect(c.cancels.map((o) => o.id)).toEqual([9n])
})

test("an own offer inside a shared level takes only its part, at any spelling of the price", () => {
  const own = [mine({ amount: 4n * S, price: { n: 26, d: 25 } })]
  const c = checkOrder(order({ amount: 30n * S, own }))
  expect(c.trades).toBe(10n * S + 6_240_000_000n)
  expect(c.cancels).toHaveLength(1)
})

test("an own offer that is the only one leaves nothing to trade", () => {
  for (const side of ["Buy", "Sell"] as const) {
    const level = { price: price(100), amount: 10n * S, offers: 1 }
    const book = { asks: side === "Buy" ? [level] : [], bids: side === "Sell" ? [level] : [] }
    const own = [mine({ side: side === "Buy" ? "Sell" : "Buy" })]
    const c = checkOrder(order({ side, book, own, anyPrice: true }))
    expect([c.trades, c.canReview]).toEqual([undefined, false])
  }
})

test("only own offers that the order can reach are named", () => {
  const own = [
    mine({ id: 1n }),
    mine({ id: 2n, price: price(104) }),
    mine({ id: 3n, side: "Buy" }),
    mine({ id: 4n, netuid: 3 }),
  ]
  const reached = (o: Partial<OrderInput>) =>
    checkOrder(order({ own, ...o })).cancels.map((x) => x.id)
  expect(reached({ isLimit: true, limit: price(100) })).toEqual([1n])
  expect(reached({ isLimit: true, limit: price(104) })).toEqual([1n, 2n])
  expect(reached({ isLimit: true, limit: price(99) })).toEqual([])
  expect(reached({ side: "Sell", isLimit: true, limit: price(100) })).toEqual([3n])
})

test("own offers that can't be read are like a book that can't be read", async () => {
  expect(checkOrder(order({ own: undefined })).canReview).toBe(false)
  expect(checkOrder(order({ own: undefined })).trades).toBeUndefined()
  const limit = { isLimit: true, limit: price(50) }
  expect(checkOrder(order({ ...limit, own: undefined })).canReview).toBe(false)
  // one that was placed between the form and the review counts too
  const read = async () => ({ book: { asks, bids: [] }, own: [mine({})], last: null })
  const later = await recheckOrder(order({ last: null }), read)
  expect([later.changed, later.check.orderPrice]).toEqual([true, price(104)])
})

test("the best level that is all the user's own is skipped: cap and impact start at the next", () => {
  const level = { price: price(90), amount: 5n * S, offers: 1 }
  const book = { asks: [level, ...asks], bids: [] }
  const own = [mine({ price: price(90), amount: 5n * S })]
  const c = checkOrder(order({ amount: 30n * S, book, own }))
  // from 0.90 the cap would end at 0.945; from 1.00 it ends at 1.05
  expect([c.orderPrice, c.trades]).toEqual([price(104), 10n * S + 10_400_000_000n])
  expect(c.now?.impact).toBeCloseTo(20.4 / 20 - 1, 6)
})

test("the book and the own offers come from the same moment", async () => {
  const book = { asks, bids: [] }
  const reader = (own: Offer[][]) => {
    let i = 0
    return {
      own: async () => own[Math.min(i++, own.length - 1)],
      book: async () => book,
      last: async () => null,
    }
  }
  expect(await readMarket(reader([[mine({})]]))).toEqual({ book, own: [mine({})], last: null })
  // one was placed in between: read again, and the newer list counts
  expect((await readMarket(reader([[], [mine({})]]))).own).toHaveLength(1)
  // partly filled in between
  const filled = mine({ amount: S })
  expect((await readMarket(reader([[mine({})], [filled]]))).own).toEqual([filled])
  // never steady, or not readable
  const changing = Array.from({ length: 9 }, (_, i) => [mine({ id: BigInt(i) })])
  await expect(readMarket(reader(changing))).rejects.toThrow("keep changing")
  const broken = { ...reader([[]]), own: () => Promise.reject(new Error("no connection")) }
  await expect(readMarket(broken)).rejects.toThrow("no connection")
})

test("far from the last trade needs the box", () => {
  const last = price(90)
  expect(checkOrder(order({ last })).far).toBe(true)
  expect(checkOrder(order({ last })).canReview).toBe(false)
  expect(checkOrder(order({ last, anyPrice: true })).canReview).toBe(true)
})

test("it waits for the last price, and for anything else it hasn't read", () => {
  expect(checkOrder(order({ last: undefined })).canReview).toBe(false)
  expect(checkOrder(order({ last: null })).canReview).toBe(true)
  expect(checkOrder(order({ available: undefined })).canReview).toBe(false)
  expect(checkOrder(order({ rules: undefined })).canReview).toBe(false)
  expect(checkOrder(order({ book: undefined })).canReview).toBe(false)
  expect(checkOrder(order({ unreadable: true })).canReview).toBe(false)
})

test("no amount, too much, too little", () => {
  expect(checkOrder(order({ amount: null })).canReview).toBe(false)
  expect(checkOrder(order({ amount: 0n })).canReview).toBe(false)
  expect(checkOrder(order({ available: S - 1n })).tooMuch).toBe(true)
  expect(checkOrder(order({ available: S - 1n })).canReview).toBe(false)
  expect(checkOrder(order({ amount: 1n })).tooSmall).toBe(true)
  expect(checkOrder(order({ amount: 1n })).canReview).toBe(false)
})

test("a limit order takes the user's price and what it gets at least", () => {
  const c = checkOrder(order({ isLimit: true, limit: price(50) }))
  expect([c.gets, c.canReview, c.askAnyPrice]).toEqual([2n * S, true, false])
  const sell = checkOrder(order({ side: "Sell", isLimit: true, limit: price(50) }))
  expect(sell.gets).toBe(S / 2n)
  // not read yet, so it can't be judged
  expect(checkOrder(order({ isLimit: true, limit: price(50), last: undefined })).canReview).toBe(
    false
  )
  expect(checkOrder(order({ isLimit: true, limit: null })).canReview).toBe(false)
  expect(checkOrder(order({ isLimit: true })).canReview).toBe(false)
})

test("WB-7: a limit price more than 5% past the best one needs the box", () => {
  const at = (o: Partial<OrderInput>) => checkOrder(order({ isLimit: true, ...o }))
  const ten = at({ amount: 50n * S, limit: price(1000) })
  expect([ten.far, ten.askAnyPrice, ten.canReview]).toEqual([true, true, false])
  // 10 at 1.00, 10 at 1.04 and 10 at 1.20 trade at once
  expect(ten.outlook?.trades).toBe(32_400_000_000n)
  expect(ten.outlook?.pastBest?.by).toBeCloseTo(9)
  expect(at({ limit: price(1000), anyPrice: true }).canReview).toBe(true)
  const fine = at({ limit: price(105) })
  expect([fine.askAnyPrice, fine.canReview, fine.outlook?.trades]).toEqual([false, true, S])
  const book = { asks: [], bids: asks.slice(0, 1) }
  const cheap = at({ side: "Sell", book, limit: price(10) })
  expect([cheap.far, cheap.canReview]).toEqual([true, false])
  // nobody on the other side: the last trade is what there is to compare with
  const empty = { asks: [], bids: [] }
  expect(at({ book: empty, limit: price(1000) }).canReview).toBe(false)
  expect(at({ book: empty, limit: price(1000), last: null }).canReview).toBe(true)
})

test("the fee reserve and a deposit stay out of the maximum", () => {
  expect(spendableSilt(S, 0n)).toBe(970_000_000n)
  expect(spendableSilt(S, S / 10n)).toBe(870_000_000n)
  expect(spendableSilt(10n, 0n)).toBe(0n)
})

test("selling from stake: the leftover is judged by what is signed, not what was typed", () => {
  const check = checkOrder(huge({ side: "Sell" }))
  const from = { side: "Sell" as const, address: "a", hotkey: "h", netuid: 2, check }
  expect(stakeSold(from)).toEqual({ address: "a", hotkey: "h", netuid: 2, amount: S })
  expect(stakeSold({ ...from, hotkey: "" })).toBeUndefined()
  expect(stakeSold({ ...from, side: "Buy" })).toBeUndefined()
})

// ---- what an order did, from the events of its own transaction ----
const event = (name: string, fields: unknown) => ({ pallet: "OrderBook", name, fields })
const placed = event("OfferPlaced", {
  offer_id: 7,
  owner: "a",
  netuid: 2,
  side: "Buy",
  amount: 100,
  price: price(104),
})
const trade = (maker: number, silt: number, alpha: number) =>
  event("Trade", { alpha, silt: BigInt(silt), maker_offer_id: maker, taker_offer_id: 7 })
const partly = (remainder: unknown) =>
  event("OfferPartiallyFilled", { offer_id: 7, filled: 60, remaining: 40, remainder })
const closed = (id: number, reason: unknown, refunded: number, side = "Sell") =>
  event("OfferClosed", { offer_id: id, side, reason, refunded })
const result = { id: 7n, side: "Buy", netuid: 2, price: price(104), refunded: 0n, cancelled: [] }

test("result: fully filled", () => {
  const events = [
    placed,
    trade(1, 60, 55),
    closed(1, "Filled", 0),
    trade(2, 40, 35),
    closed(7, "Filled", 0, "Buy"),
  ]
  expect(readResult(events)).toEqual({ ...result, paid: 100n, got: 90n, waits: 0n })
})

test("result: partly filled, the rest waits", () => {
  // another offer closing doesn't mean this one did
  const events = [placed, trade(1, 60, 55), closed(1, "Filled", 0)]
  for (const remainder of ["Rested", { Rested: null }])
    expect(readResult([...events, partly(remainder)])).toEqual({
      ...result,
      paid: 60n,
      got: 55n,
      waits: 40n,
    })
})

test("result: partly filled, the rest refunded", () => {
  expect(
    readResult([
      placed,
      trade(1, 60, 55),
      closed(7, { CrossingLimit: null }, 40, "Buy"),
      partly("Refunded"),
    ])
  ).toEqual({ ...result, paid: 60n, got: 55n, waits: 0n, refunded: 40n })
})

test("result: nothing filled", () => {
  const none = { ...result, paid: 0n, got: 0n }
  expect(readResult([placed])).toEqual({ ...none, waits: 100n })
  expect(readResult([placed, closed(7, "Dust", 100, "Buy")])).toEqual({
    ...none,
    waits: 0n,
    refunded: 100n,
  })
})

test("result: a sell, with an own buy order cancelled and the fee paid in alpha", () => {
  const sell = { offer_id: 8n, netuid: 2, side: { Sell: null }, amount: 50n, price: price(90) }
  const fee = { alpha: 3n, silt: 3n, maker_offer_id: 4, taker_offer_id: 18446744073709551615n }
  expect(
    readResult([
      event("Trade", fee),
      event("OfferPlaced", sell),
      closed(5, "SelfTrade", 20, "Buy"),
      event("SelfTradePrevented", { taker_offer: 8, cancelled_offer: 5 }),
      event("Trade", { alpha: 50n, silt: 45n, maker_offer_id: 6, taker_offer_id: 8n }),
      closed(8, "Filled", 0),
    ])
  ).toEqual({
    id: 8n,
    side: "Sell",
    netuid: 2,
    price: price(90),
    paid: 50n,
    got: 45n,
    waits: 0n,
    refunded: 0n,
    cancelled: [{ id: 5n, side: "Buy", refunded: 20n }],
  })
})

test("result: events that don't say are never 'nothing was traded'", () => {
  expect(readResult([])).toBeUndefined()
  expect(readResult([placed, trade(1, 60, 55)])).toBeUndefined()
})

test("result: a field that can't be read gives no result, and never an error", () => {
  const without = (e: ReturnType<typeof event>, key: string) => {
    const { [key]: _, ...fields } = e.fields as Record<string, unknown>
    return { ...e, fields }
  }
  const full = [placed, trade(1, 60, 55), partly("Rested"), closed(5, "SelfTrade", 20)]
  expect(readResult(full)).toBeDefined()
  const needed = [
    ["offer_id", "netuid", "side", "price"],
    ["alpha", "taker_offer_id"],
    ["offer_id", "filled", "remaining", "remainder"],
    ["offer_id", "side", "refunded"],
  ]
  for (const [i, keys] of needed.entries())
    for (const key of keys)
      expect(
        readResult(full.map((e, j) => (i === j ? without(e, key) : e))),
        `${full[i].name} without ${key}`
      ).toBeUndefined()
  // the whole amount waits when nothing traded, so it has to be there
  expect(readResult([without(placed, "amount")])).toBeUndefined()
  expect(readResult([{ ...placed, fields: undefined }])).toBeUndefined()
})
