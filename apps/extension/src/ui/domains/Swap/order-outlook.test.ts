// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from "vitest"
import type { DecodedCall } from "../../silt/chain/describe"
import { orderOutlook, ordersIn, type SiteOrder } from "./order-outlook"
import type { Market } from "./swap-order"

const S = 1_000_000_000n
const price = (n: number) => ({ n, d: 100 })
const level = (n: number, offers = 1) => ({ price: price(n), amount: 10n * S, offers })
const market = (m: Partial<Market> = {}): Market => ({
  book: { asks: [level(100), level(104), level(120)], bids: [level(96), level(90)] },
  own: [],
  last: price(100),
  ...m,
})
const order = (o: Partial<SiteOrder> = {}): SiteOrder => ({
  netuid: 2,
  side: "Buy",
  amount: 5n * S,
  price: price(104),
  nowOnly: false,
  sharesBook: false,
  ...o,
})
const call = (module: string, fn: string, args: Record<string, unknown>): DecodedCall => ({
  call_module: module,
  call_function: fn,
  call_args: Object.entries(args).map(([name, value]) => ({ name, type: "", value })),
})
const place = (o: Record<string, unknown> = {}) =>
  call("OrderBook", "place_offer", {
    netuid: 2,
    side: "Buy",
    amount: 5n * S,
    price: price(104),
    stake_to: null,
    from_hotkey: null,
    on_limit: "Rest",
    ...o,
  })

test("the order comes from the decoded call, also inside batches", () => {
  expect(ordersIn(place())).toEqual([order()])
  expect(ordersIn(call("Balances", "transfer_keep_alive", { dest: "a", value: 1n }))).toEqual([])
  for (const batch of ["batch", "batch_all", "force_batch"]) {
    const calls = [
      place(),
      call("System", "remark", {}),
      place({ side: { Sell: null }, on_limit: { Cancel: null } }),
      place({ netuid: 3 }),
    ]
    expect(ordersIn(call("Utility", batch, { calls }))).toEqual([
      order({ sharesBook: true }),
      order({ side: "Sell", nowOnly: true, sharesBook: true }),
      order({ netuid: 3 }),
    ])
  }
})

test("WB-5: a changed order is judged like a new one, by the order it changes", () => {
  const change = (o: Record<string, unknown> = {}) =>
    call("OrderBook", "update_offer", {
      offer_id: 7n,
      new_amount: 5n * S,
      new_price: price(40),
      ...o,
    })
  const offer = {
    id: 7n,
    netuid: 2,
    side: "Sell" as const,
    amount: S,
    price: price(130),
    stakeTo: null,
  }
  const [found] = ordersIn(change(), offer)
  expect(found).toEqual(order({ side: "Sell", price: price(40) }))
  // a sell moved far below the best bid sells at once, and the review warns
  const outlook = orderOutlook(found, market({ own: [offer] }))
  expect(outlook?.trades).toBe(5n * S)
  expect(outlook?.pastBest?.by).toBeCloseTo(1 - 40 / 96)
  // said to be unreadable, never left out
  expect(ordersIn(change())).toEqual([undefined])
  expect(ordersIn(change(), { ...offer, id: 8n })).toEqual([undefined])
  expect(ordersIn(change({ new_amount: 0n }))).toEqual([])
})

test("a buy and a sell that trade in full", () => {
  expect(orderOutlook(order(), market())).toMatchObject({
    trades: 5n * S,
    waits: 0n,
    atLeast: false,
  })
  const sell = order({ side: "Sell", price: price(96) })
  expect(orderOutlook(sell, market())).toMatchObject({ trades: 5n * S, waits: 0n })
})

test("in part: the rest waits", () => {
  // 10 at 1.00 and 10 at 1.04
  expect(orderOutlook(order({ amount: 30n * S }), market())).toMatchObject({
    trades: 20_400_000_000n,
    waits: 9_600_000_000n,
    atLeast: false,
  })
  // a bid of 10 SILT at 0.96 takes 10.41 alpha
  const sell = orderOutlook(order({ side: "Sell", amount: 30n * S, price: price(95) }), market())
  expect(sell?.trades).toBe(10_416_666_666n)
  expect(sell?.waits).toBe(30n * S - 10_416_666_666n)
})

test("not at all: everything waits", () => {
  const none = { trades: 0n, waits: 5n * S, atLeast: false }
  expect(orderOutlook(order({ price: price(99) }), market())).toMatchObject(none)
  expect(orderOutlook(order({ side: "Sell", price: price(97) }), market())).toMatchObject(none)
  const empty = market({ book: { asks: [], bids: [] } })
  expect(orderOutlook(order(), empty)).toMatchObject(none)
})

test("a book that ends before the limit price only says the least", () => {
  const asks = Array.from({ length: 12 }, (_, i) => level(100 + i))
  const at = (n: number) =>
    orderOutlook(order({ amount: 500n * S, price: price(n) }), market({ book: { asks, bids: [] } }))
      ?.atLeast
  expect([at(150), at(111), at(110)]).toEqual([true, true, false])
  // enough is visible
  expect(
    orderOutlook(order({ price: price(150) }), market({ book: { asks, bids: [] } }))?.atLeast
  ).toBe(false)
})

test("more offers than one call takes", () => {
  const book = { asks: [level(100, 30), level(104, 9)], bids: [] }
  expect(orderOutlook(order({ amount: 5n * S }), market({ book }))?.manyOffers).toBe(false)
  expect(orderOutlook(order({ amount: 15n * S }), market({ book }))?.manyOffers).toBe(true)
})

test("a limit past 5% of the best price, or of the last trade", () => {
  const fine = orderOutlook(order({ price: price(105) }), market())
  expect([fine?.pastBest, fine?.pastLast]).toEqual([undefined, undefined])
  const far = orderOutlook(order({ price: price(150) }), market({ last: price(120) }))
  expect(far?.pastBest?.by).toBeCloseTo(0.5)
  expect(far?.pastLast?.by).toBeCloseTo(0.25)
  const sell = order({ side: "Sell", price: price(48) })
  expect(orderOutlook(sell, market())?.pastBest?.by).toBeCloseTo(0.5)
  expect(orderOutlook(sell, market({ last: null }))?.pastLast).toBeUndefined()
})

test("the signer's own offers don't count", () => {
  const own = [
    { id: 9n, netuid: 2, side: "Sell" as const, amount: 10n * S, price: price(100), stakeTo: null },
  ]
  const o = orderOutlook(order({ amount: 30n * S }), market({ own }))
  expect([o?.trades, o?.cancels.length]).toEqual([10_400_000_000n, 1])
})

test("a price that can't be read gives no answer", () => {
  expect(orderOutlook(order({ price: { n: 1, d: 0 } }), market())).toBeUndefined()
})

test("an order with a field that can't be read is still counted, as unreadable", () => {
  for (const key of ["netuid", "side", "amount", "price", "on_limit"])
    expect(ordersIn(place({ [key]: undefined })), key).toEqual([undefined])
  expect(ordersIn(place({ price: { n: 1 } }))).toEqual([undefined])
  // the others in the batch are still read
  const batch = call("Utility", "batch_all", { calls: [place({ amount: undefined }), place()] })
  expect(ordersIn(batch)).toEqual([undefined, order()])
  expect(ordersIn(call("Utility", "batch", { calls: undefined }))).toEqual([undefined])
  expect(ordersIn(call("Utility", "batch", { calls: [undefined] }))).toEqual([undefined])
})

test("what can't be read gives no outlook, and never an error", () => {
  expect(orderOutlook(undefined, market())).toBeUndefined()
  for (const key of ["amount", "price"])
    expect(
      orderOutlook({ ...order(), [key]: undefined } as unknown as SiteOrder, market()),
      key
    ).toBeUndefined()
  for (const key of ["book", "own"])
    expect(
      orderOutlook(order(), { ...market(), [key]: undefined } as unknown as Market),
      key
    ).toBeUndefined()
})
