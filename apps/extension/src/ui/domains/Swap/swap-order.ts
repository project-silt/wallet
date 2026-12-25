// SPDX-License-Identifier: GPL-3.0-or-later
// The rules an order on Silt's book has to pass before it can be reviewed: those of 4.1's Trade
// screen. Amounts are grains; the estimate and the 5% cap come from silt/chain/estimate.ts.

import { placeOffer } from "../../silt/chain/calls"
import { type Estimate, estimate, MAX_SLIP_PERCENT, versusLast } from "../../silt/chain/estimate"
import type { Book, Level, MarketRules, Offer, Price } from "../../silt/chain/reads"
import { percentText } from "../../silt/chain/subnetTools"
import { formatPrice, showAmount, toBig } from "../../silt/chain/units"
import { type Outlook, orderOutlook } from "./order-outlook"

export type Side = "Buy" | "Sell"

/** SILT kept for fees when spending the maximum: the review asks for up to about 0.019. */
const FEE_RESERVE = 30_000_000n

/** SILT that can be spent on an order, after the fee reserve and a limit order's deposit. */
export const spendableSilt = (free: bigint, deposit: bigint) =>
  free > FEE_RESERVE + deposit ? free - FEE_RESERVE - deposit : 0n

const samePrice = (a: Price, b: Price) => BigInt(a.n) * BigInt(b.d) === BigInt(b.n) * BigInt(a.d)
export const isDearer = (a: Price, b: Price) =>
  BigInt(a.n) * BigInt(b.d) > BigInt(b.n) * BigInt(a.d)

/**
 * The book without the account's own offers. The chain never trades those against its orders: it
 * cancels them on the way (SelfTradePrevented), so counting them would sign more than can fill.
 */
export function withoutOwn(book: Book, own: Offer[], netuid: number): Book {
  const rest = (levels: Level[], side: Side) =>
    levels.flatMap((l) => {
      const mine = own.filter(
        (o) => o.netuid === netuid && o.side === side && samePrice(o.price, l.price)
      )
      const amount = l.amount - mine.reduce((sum, o) => sum + o.amount, 0n)
      return amount > 0n ? [{ ...l, amount, offers: l.offers - mine.length }] : []
    })
  return { asks: rest(book.asks, "Sell"), bids: rest(book.bids, "Buy") }
}

/** The account's own offers on the other side that an order up to `limit` would cancel. */
export const ownInTheWay = (own: Offer[], netuid: number, side: Side, limit: Price): Offer[] =>
  own.filter(
    (o) =>
      o.netuid === netuid &&
      o.side !== side &&
      !(side === "Buy" ? isDearer(o.price, limit) : isDearer(limit, o.price))
  )

export type OrderInput = {
  netuid: number | undefined
  side: Side
  /** SILT to spend or alpha to sell */
  amount: bigint | null
  /** a price of the user's own instead of the best one now */
  isLimit: boolean
  /** undefined: not typed; null: not a price */
  limit: Price | null | undefined
  /** the user ticked the box for this very order: go past the 5% cap */
  anyPrice: boolean
  book: Book | undefined
  /** the account's open offers; undefined: not read, so the book can't be judged either */
  own: Offer[] | undefined
  /** undefined: not read yet; null: nothing traded yet */
  last: Price | null | undefined
  /** undefined: not read yet */
  available: bigint | undefined
  rules: MarketRules | undefined
  /** the book, the last price or the balance can't be read right now */
  unreadable: boolean
}

export type OrderCheck = {
  /**
   * What is signed, spent or sold: at the user's own price the typed amount, now only what the
   * book fills (audit TR-3). Signing more would leave the rest waiting at the worst price reached.
   */
  trades?: bigint
  /** typed, but nobody trades it now: it stays in the account and is not part of the order */
  stays: bigint
  now?: Estimate
  whole?: Estimate
  /** more could fill, but only past the 5% cap */
  capped: boolean
  /** worse than the last trade by this much; undefined when nothing has traded yet */
  behind?: number
  /** worse than the last trade by more than the cap; at the user's own price, or than the best */
  far: boolean
  /** at the user's own price: what it does on the book now. It can trade at once (audit WB-7). */
  outlook?: Outlook
  tooSmall: boolean
  /** the typed amount is large enough, but the part that can trade now is not */
  fillsTooLittle: boolean
  tooMuch: boolean
  orderPrice?: Price
  /** what the order gets: about this now, at least this at the user's own price */
  gets?: bigint
  /** own offers on the other side: the chain cancels those the order reaches */
  cancels: Offer[]
  /** show the box to go past the cap */
  askAnyPrice: boolean
  canReview: boolean
}

export function checkOrder(o: OrderInput): OrderCheck {
  const amount = o.amount || undefined
  const { own, netuid } = o
  const book = o.book && own && netuid !== undefined ? withoutOwn(o.book, own, netuid) : undefined
  const now = amount && !o.isLimit ? estimate(book, o.side, amount, o.anyPrice) : undefined
  const whole = amount && !o.isLimit ? estimate(book, o.side, amount, true) : undefined
  const capped = !!now && !!whole && whole.used > now.used
  const behind = now && versusLast(now, o.side, o.last)
  const outlook =
    amount && o.isLimit && o.limit && o.book && own && netuid !== undefined && o.last !== undefined
      ? orderOutlook(
          {
            netuid,
            side: o.side,
            amount,
            price: o.limit,
            nowOnly: false,
            sharesBook: false,
          },
          { book: o.book, own, last: o.last }
        )
      : undefined
  const far = o.isLimit
    ? !!outlook?.pastBest || !!outlook?.pastLast
    : behind !== undefined && behind > MAX_SLIP_PERCENT / 100
  const tooSmall = !!amount && !!o.rules && amount < o.rules.minOffer
  const trades = o.isLimit ? amount : now?.used || undefined
  const fillsTooLittle = !!trades && !!o.rules && !tooSmall && trades < o.rules.minOffer
  const tooMuch = !!amount && o.available !== undefined && amount > o.available
  const orderPrice = (o.isLimit ? o.limit : now?.limit) ?? undefined
  const gets = !o.isLimit
    ? now?.gets
    : amount && orderPrice
      ? o.side === "Buy"
        ? (amount * BigInt(orderPrice.d)) / BigInt(orderPrice.n)
        : (amount * BigInt(orderPrice.n)) / BigInt(orderPrice.d)
      : undefined
  return {
    trades,
    stays: amount && now ? amount - now.used : 0n,
    now,
    whole,
    capped,
    behind,
    far,
    outlook,
    tooSmall,
    fillsTooLittle,
    tooMuch,
    orderPrice,
    gets,
    cancels:
      own && netuid !== undefined && orderPrice ? ownInTheWay(own, netuid, o.side, orderPrice) : [],
    askAnyPrice: o.isLimit ? far : !!whole && (capped || o.anyPrice || far),
    canReview:
      !!trades &&
      !!orderPrice &&
      !!o.rules &&
      !!book &&
      o.available !== undefined &&
      !o.unreadable &&
      !tooMuch &&
      !tooSmall &&
      !fillsTooLittle &&
      // Every order waits for the last price, and for the box if its price is far off.
      o.last !== undefined &&
      (o.isLimit ? !!outlook : !!now?.used) &&
      (!far || o.anyPrice),
  }
}

/** What an order is judged by, all read at about the same moment. */
export type Market = { book: Book; own: Offer[]; last: Price | null }

/** A node that never answers is a failed read. */
export async function withTimeout<T>(read: Promise<T>, ms = 10_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("No answer from the node")), ms)
  })
  return Promise.race([read, late]).finally(() => clearTimeout(timer))
}

/**
 * Own offers and the book belong together, but each is read at the newest block: the own offers are
 * read again after the book, until both readings agree. Rejects when they never do.
 */
export async function readMarket(
  read: {
    own: () => Promise<Offer[]>
    book: () => Promise<Book>
    last: () => Promise<Price | null>
  },
  tries = 4
): Promise<Market> {
  const key = (own: Offer[]) =>
    own.map((o) => `${o.id}:${o.amount}:${o.price.n}/${o.price.d}`).join()
  let before = await read.own()
  for (let i = 0; i < tries; i++) {
    const [book, last] = await Promise.all([read.book(), read.last()])
    const own = await read.own()
    if (key(own) === key(before)) return { book, own, last }
    before = own
  }
  throw new Error("The account's orders keep changing")
}

/**
 * The same order against the market read just now, and whether they differ from what
 * the user saw: another amount trades, or the worst price is worse. Rejects when the read does, or
 * gives no answer in time.
 */
export async function recheckOrder(
  o: OrderInput,
  read: () => Promise<Market>,
  timeoutMs?: number
): Promise<{ check: OrderCheck; market: Market; changed: boolean }> {
  const seen = checkOrder(o)
  const market = await withTimeout(read(), timeoutMs)
  const check = checkOrder({ ...o, ...market, unreadable: false })
  const [was, is] = [seen.now, check.now]
  const worse =
    !!was &&
    !!is &&
    (o.side === "Buy" ? isDearer(is.limit, was.limit) : isDearer(was.limit, is.limit))
  return { check, market, changed: was?.used !== is?.used || worse }
}

/** The transaction for an order, all of it from the one amount that trades. */
export function orderDraft(o: {
  address: string
  netuid: number
  symbol: string
  side: Side
  isLimit: boolean
  /** OrderCheck.trades */
  trades: bigint
  price: Price
  stakeTo: string
  fromHotkey: string
  deposit: bigint
}) {
  return {
    address: o.address,
    call: placeOffer({
      netuid: o.netuid,
      side: o.side,
      amount: o.trades,
      price: o.price,
      stakeTo: o.stakeTo || null,
      fromHotkey: o.fromHotkey || null,
      // "Cancel" only returns the rest when the chain stops at its limit of 32 offers. If others
      // trade first, the rest of a trade now rests on the book at the limit price all the same.
      rest: o.isLimit,
    }),
    summary: `${o.side} ${o.symbol}: ${showAmount(o.trades)} ${o.side === "Buy" ? "SILT" : o.symbol} at ${formatPrice(o.price)} SILT each`,
    spendSilt: (o.side === "Buy" ? o.trades : 0n) + o.deposit,
  }
}

/**
 * The stake an order takes its alpha from, by the amount that is signed. Undefined for a buy and
 * for free alpha.
 */
export const stakeSold = (o: {
  side: Side
  address: string
  hotkey: string
  netuid: number
  check: OrderCheck
}) =>
  o.side === "Sell" && o.hotkey && o.check.trades
    ? { address: o.address, hotkey: o.hotkey, netuid: o.netuid, amount: o.check.trades }
    : undefined

export const percent = (x: number) => percentText(x)

/** An enum is decoded as its name, or as an object with its name as the key. */
export const variantName = (v: unknown) =>
  typeof v === "string" ? v : v && typeof v === "object" ? Object.keys(v)[0] : undefined

// Values from a decoded call or event. Each throws on what it can't read, as toBig does: a missing
// field must never pass for the other side, for subnet 0 or for no price.
export const readSide = (v: unknown): Side => {
  const name = variantName(v)
  if (name === "Buy" || name === "Sell") return name
  throw new Error("The wallet can't read which side an order is on")
}
export const readPrice = (v: unknown): Price => {
  const price = v as Price | undefined
  if (toBig(price?.n) > 0n && toBig(price?.d) > 0n) return price as Price
  throw new Error("The wallet can't read an order's price")
}

export type OrderResult = {
  id: bigint
  side: Side
  netuid: number
  price: Price
  /** traded: in the order's own unit (SILT for a buy, alpha for a sell), and what came in */
  paid: bigint
  got: bigint
  /** left on the book as an open order, in the order's own unit */
  waits: bigint
  /** not traded and given back, in the order's own unit */
  refunded: bigint
  /** own orders on the other side that the chain cancelled on the way */
  cancelled: { id: bigint; side: Side; refunded: bigint }[]
}

/**
 * What an order did in its block, only from the events of its own transaction. Undefined when they
 * don't say, or can't be read: that is never "nothing was traded". Never throws, as it is called
 * while the result of a sent order is shown.
 */
export function readResult(events: TxEvents): OrderResult | undefined {
  try {
    return resultFrom(events)
  } catch {
    return undefined
  }
}

type TxEvents = { pallet: string; name: string; fields: unknown }[]

function resultFrom(events: TxEvents): OrderResult | undefined {
  const fields = (name: string) =>
    events
      .filter((e) => e.pallet === "OrderBook" && e.name === name)
      .map((e) => e.fields as Record<string, unknown>)
  const [placed] = fields("OfferPlaced")
  if (!placed) return undefined
  const id = toBig(placed.offer_id)
  const side = readSide(placed.side)
  // A fee paid by selling alpha is a trade too, but not this order's.
  const trades = fields("Trade").filter((f) => toBig(f.taker_offer_id) === id)
  const sum = (key: string) => trades.reduce((s, f) => s + toBig(f[key]), 0n)
  const closed = fields("OfferClosed")
  const end = closed.find((f) => toBig(f.offer_id) === id)
  const partly = fields("OfferPartiallyFilled").find((f) => toBig(f.offer_id) === id)
  // It rests unless it was closed, and neither says so when nothing of it was traded.
  if (trades.length && !end && variantName(partly?.remainder) !== "Rested") return undefined

  return {
    id,
    side,
    netuid: Number(toBig(placed.netuid)),
    price: readPrice(placed.price),
    paid: partly ? toBig(partly.filled) : sum(side === "Buy" ? "silt" : "alpha"),
    got: sum(side === "Buy" ? "alpha" : "silt"),
    waits: end ? 0n : toBig(partly ? partly.remaining : placed.amount),
    refunded: end ? toBig(end.refunded) : 0n,
    cancelled: closed
      .filter((f) => variantName(f.reason) === "SelfTrade")
      .map((f) => ({
        id: toBig(f.offer_id),
        side: readSide(f.side),
        refunded: toBig(f.refunded),
      })),
  }
}
