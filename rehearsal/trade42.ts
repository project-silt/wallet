// The order book inside the real Swap screens (4.2), in the built extension on a test network:
// a throwaway account buys alpha, sells some, rests a limit order and cancels it. Then it looks
// at, and doesn't sign, an order past the 5% cap and one far from the last trade. On a thin market
// it signs an order larger than the book. Every balance and offer is read back from the chain
// before and after. Moves FUND SILT (default 4) and gives everything back.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=private-dir [MARKET=2] [THIN=4] [ONLY=audit|rest|states|own] [PART=1] [SHOTS=dir] node trade42.ts
import { writeFileSync } from "node:fs"
import { giveBack, makeAccount, sendOrStop, untilFinal } from "./account42.ts"
import { CryptoType, client, devSend, funder, Keypair } from "./devtx.ts"
import { cancelOffer, placeOffer, transferAlpha, transferSilt } from "./lib/calls.ts"
import { estimate, versusLast } from "./lib/estimate.ts"
import {
  alphaPositions,
  lastPrice,
  offersOf,
  orderBook,
  siltBalance,
  subnets,
} from "./lib/reads.ts"
import type { SiltCall } from "./lib/tx.ts"
import { formatAmount, parseAmount } from "./lib/units.ts"
import { openWallet } from "./wallet.ts"

const MARKET = Number(process.env.MARKET ?? 2)
/** few offers, so that a small order is larger than its book */
let THIN = Number(process.env.THIN ?? 4)
const ONLY = process.env.ONLY
/** as in silt/settings.ts */
const ACTIVITY_KEY = "siltActivity"
const ONE = 1_000_000_000n
const wallet = await openWallet("trade42")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const account = await makeAccount(wallet, "Trader")
const { own, tab: dash } = account

/** The funder is shared: when another copy used its nonce first, nothing was sent. Try again. */
const funderSend = async (what: string, call: SiltCall) => {
  for (let tries = 0; ; tries++)
    try {
      const r = await devSend(funder, call)
      check(what, r.ok, r.ok ? r.hash : r.error)
      if (!r.ok) throw new Error(`${what}: ${r.error}`)
      return
    } catch (e) {
      if (tries > 8 || ![1010, 1014].includes((e as { code?: number }).code ?? 0)) throw e
      await new Promise((done) => setTimeout(done, 9_000))
    }
}
const purse = async () => (await siltBalance(client, funder.ss58Address)).free
const purseBefore = await purse()
console.log(`     the funder holds ${formatAmount(purseBefore, 9)} SILT`)
const FUND = parseAmount(process.env.FUND ?? "4")
if (purseBefore < FUND + 2n * ONE) throw new Error("The funder would keep less than 2 SILT")
await funderSend("fund it", transferSilt(own, FUND))

const read = async (market = MARKET) => {
  const [silt, positions, offers] = await Promise.all([
    siltBalance(client, own),
    alphaPositions(client, own),
    offersOf(client, own),
  ])
  const p = positions.find((x) => x.netuid === market)
  const staked = p?.staked.reduce((s, x) => s + x.amount, 0n) ?? 0n
  return { silt: silt.free, alpha: p?.free ?? 0n, staked, offers }
}
type State = Awaited<ReturnType<typeof read>>
const text = (s: State) =>
  `${formatAmount(s.silt, 9)} SILT, ${formatAmount(s.alpha, 9)} free alpha, ${formatAmount(s.staked, 9)} staked, ${s.offers.length} offers`

const list = await subnets(client)
const symbolOf = (n: number) => list.find((s) => s.netuid === n)?.symbol ?? `SN${n}`
const symbol = symbolOf(MARKET)

// ---- the popup's Swap ----
const tab = await ctx.newPage()
await tab.setViewportSize({ width: 400, height: 600 })
await tab.goto(url("popup.html#/portfolio"))
await tab.waitForTimeout(8000)
await shot(tab, "t42-01-popup")

const modal = tab.locator("#swap-modal")
const openSwap = async () => {
  await tab.getByRole("button", { name: "Swap", exact: true }).first().click()
  await modal.getByText("Select token").first().waitFor()
}
const pick = async (which: "from" | "to", name: string) => {
  const buttons = modal.locator("button[aria-haspopup=dialog]")
  await buttons.nth(which === "from" ? 0 : 1).click()
  const picker = tab.locator("#swap-modal-token-picker")
  await picker.getByTestId("token-picker-row").first().waitFor()
  const names = await picker.getByTestId("picker-token-name").allInnerTexts()
  await shot(tab, `t42-picker-${which}-${name}`)
  // only the rows in view are drawn: look for it as a user would
  await picker.getByPlaceholder("Search by token").fill(name)
  await tab.waitForTimeout(600) // the rows change places after typing: a click at once hits another one
  await picker.getByTestId("picker-token-name").getByText(name, { exact: true }).first().click()
  await tab.waitForTimeout(800)
  return names
}
const amount = (v: string) => modal.locator("#swap-amount-input").fill(v)
const reviewButton = () => modal.getByRole("button", { name: "Review", exact: true })
/** The market moves while the form is open: tick the "anyway" box whenever it asks, then review. */
const reviewAnyway = async () => {
  const box = modal.locator("input[type=checkbox]")
  for (let i = 0; i < 20; i++) {
    if ((await box.count()) && !(await box.isChecked())) await box.check()
    if (await reviewButton().isEnabled()) {
      const clicked = await reviewButton()
        .click({ timeout: 1_000 })
        .then(
          () => true,
          () => false
        )
      // the book is read again here: if it moved, the form says so and the user reviews once more
      const opened = modal.getByTestId("review")
      if (
        clicked &&
        (await opened.waitFor({ timeout: 8_000 }).then(
          () => true,
          () => false
        ))
      )
        return
      if (clicked) {
        const why = modal.getByText(/order book just changed|can't be read right now/)
        console.log(
          `     not reviewed yet: ${(await why.count()) ? await why.first().innerText() : "no reason shown"}`
        )
      }
    }
    await tab.waitForTimeout(1_000)
  }
  throw new Error("No review after 20 tries")
}
const closeSwap = async () => {
  await tab.reload()
  await tab.waitForTimeout(5000)
}

const sign = async (
  name: string,
  market = MARKET,
  o: { justBefore?: () => Promise<void>; keepOpen?: boolean } = {}
) => {
  const before = await read(market)
  const b = modal.getByRole("button", { name: /^(Swap|Place order|Cancel order)$/ })
  await modal.getByTestId("review").waitFor()
  await modal.getByText("test SILT, no value").waitFor()
  await tab
    .locator("#swap-modal button:not([disabled])", { hasText: /^(Swap|Place order|Cancel order)$/ })
    .waitFor()
  await shot(tab, `t42-${name}-confirm`)
  const review = (await modal.getByTestId("review").innerText()).replace(/\n+/g, " | ")
  console.log(`     ${review}`)
  await o.justBefore?.()
  await b.click()
  const progress = modal.getByTestId("swap-progress")
  await progress.waitFor()
  await progress.getByText(/block #/).waitFor({ timeout: 120_000 })
  await tab.waitForTimeout(2500)
  await shot(tab, `t42-${name}-result`)
  const said = (await progress.innerText()).replace(/\n+/g, " | ")
  const link = await progress.getByRole("link").first().getAttribute("href")
  const hash = link?.match(/0x[0-9a-f]{64}/)?.[0] ?? link
  await tab.waitForTimeout(3000)
  const after = await read(market)
  console.log(`     ${said}`)
  console.log(`     tx ${hash}`)
  console.log(`     before: ${text(before)}`)
  console.log(`     after:  ${text(after)}`)
  if (!o.keepOpen) {
    await progress.getByRole("button", { name: "Close" }).click()
    await tab.waitForTimeout(1000)
  }
  return { before, after, said, review }
}

// The chain leaves what a trade now can't fill on the book (the price can move before it lands).
const toldWhereTheRestWent = (name: string, r: { before: State; after: State; said: string }) => {
  const rests = r.after.offers.length > r.before.offers.length
  check(
    `${name}: the result says where the rest went`,
    rests === /on the order book/.test(r.said),
    rests ? "it rests on the book" : "it all traded"
  )
}

const cancelLast = async (name: string) => {
  await openSwap()
  await pick("from", "SILT")
  await pick("to", symbol)
  const market = modal.getByRole("button", { name: /^Order book/ })
  await market.scrollIntoViewIfNeeded()
  await market.click()
  await modal.getByTestId("order-book").waitFor()
  await tab.waitForTimeout(800)
  await shot(tab, "t42-06-book")
  await modal.getByText("Recent trades").click()
  await tab.waitForTimeout(4000)
  await shot(tab, "t42-07-trades")
  await modal.getByText("My open orders").click()
  await modal.getByTestId("open-order").first().waitFor()
  await shot(tab, "t42-08-orders")
  await modal.getByTestId("open-order").last().getByRole("button", { name: "Cancel" }).click()
  const r = await sign(name)
  check(`${name}: the order is gone`, r.after.offers.length === r.before.offers.length - 1)
  return r
}
/** A trade now. If the price moved first and it rests, cancel it and try again, as a user would. */
const tradeNow = async (name: string, fill: () => Promise<void>) => {
  for (let attempt = 1; ; attempt++) {
    await openSwap()
    await fill()
    await tab.waitForTimeout(3000)
    await shot(tab, `t42-${name}-form`)
    await reviewAnyway() // prints every time the form says no, and why
    const r = await sign(name)
    toldWhereTheRestWent(name, r)
    if (r.after.offers.length === r.before.offers.length || attempt === 5) return r
    await cancelLast(`cancel-${name}`)
  }
}

const orders = (s: State) =>
  s.offers.length
    ? s.offers
        .map(
          (o) =>
            `#${o.id} ${o.side} SN${o.netuid} ${formatAmount(o.amount, 9)} at ${o.price.n / o.price.d}`
        )
        .join(", ")
    : "none"
/** The newest entry of the wallet's own Activity, as it stored it, and its line on the page. */
const activity = async () => {
  await dash.goto(url("dashboard.html#/tx-history"))
  await dash.reload()
  const row = dash.getByTestId("tx-history-row-transaction").first()
  await row.waitFor()
  await dash.waitForTimeout(1500)
  const [entry] = await dash.evaluate(
    async ([key, who]) =>
      (await (globalThis as any).chrome.storage.local.get(key))[key]?.[who] ?? [],
    [ACTIVITY_KEY, own]
  )
  return `${(await row.innerText()).replace(/\n+/g, " | ")} | ${JSON.stringify(entry)}`
}
const proof = async (r: { before: State; after: State }) => {
  console.log(`     open orders before: ${orders(r.before)}`)
  console.log(`     open orders after:  ${orders(r.after)}`)
  console.log(`     Activity: ${await activity()}`)
}

/** A third account that sells on the thin market: the funder buys there itself, see below. */
let seller: Pick<typeof account, "own" | "kp" | "file"> | undefined
/**
 * Puts some of the funder's alpha up for sale when the bots have (almost) none left on a market:
 * these runs buy it empty, and then the wallet rightly has nothing to buy.
 */
const restock = async (market: number) => {
  const worth = (p: { n: number; d: number }) => p.n / p.d
  const { asks, bids } = await orderBook(client, market)
  const onOffer = asks.reduce((sum, l) => sum + (Number(l.amount) / 1e9) * worth(l.price), 0)
  if (onOffer > 1) return
  const last = await lastPrice(client, market)
  const held =
    (await alphaPositions(client, funder.ss58Address)).find((p) => p.netuid === market)?.free ?? 0n
  const price = Math.max(last ? worth(last) : 0, bids.length ? worth(bids[0].price) * 1.03 : 0)
  // two offers of about 1 SILT
  const each = BigInt(Math.round(1e9 / price))
  if (!price || held < each * 2n) {
    console.log(`     ${symbolOf(market)} has ${onOffer} SILT on offer and the funder none to add`)
    return
  }
  if (!seller) {
    const words: string = Keypair.generateMnemonic(24)
    const kp = Keypair.fromMnemonic(words, CryptoType.MlDsa65Fixed)
    const file = `${process.env.KEEP}/throwaway-${kp.ss58Address}.phrase`
    writeFileSync(file, words, { mode: 0o600 })
    seller = { own: kp.ss58Address, kp, file }
    await funderSend("a seller: SILT for its fees", transferSilt(seller.own, ONE / 5n))
  }
  await funderSend(`a seller: ${symbolOf(market)}`, transferAlpha(seller.own, market, each * 2n))
  for (const step of [1, 1.02])
    await sendOrStop(
      check,
      `it offers ${symbolOf(market)} at ${(price * step).toFixed(4)} SILT`,
      seller.kp,
      placeOffer({
        netuid: market,
        side: "Sell",
        amount: each,
        price: { n: Math.round(price * step * 10_000), d: 10_000 },
        rest: true,
      })
    )
}

/** Types far more than a thin book holds, at any price: only what it fills may be signed. */
const largerThanTheBook = async () => {
  // bots fill the books: the market has to be one that the account's SILT can empty
  const { silt } = await read(MARKET)
  let thinnest: { netuid: number; used: bigint } | undefined
  for (const { netuid } of list) {
    const used = estimate(await orderBook(client, netuid), "Buy", silt, true)?.used ?? 0n
    if (used > ONE / 100n && (!thinnest || used < thinnest.used)) thinnest = { netuid, used }
  }
  if (!thinnest || thinnest.used > silt - ONE / 2n) {
    console.log(
      `GAP  larger than the book: no market sells less than the account holds (${formatAmount(silt, 9)} SILT; the thinnest takes ${formatAmount(thinnest?.used ?? 0n, 9)})`
    )
    return
  }
  THIN = thinnest.netuid
  console.log(
    `     the thinnest market is ${symbolOf(THIN)}: ${formatAmount(thinnest.used, 9)} SILT`
  )
  const says = modal.getByText(/^Only .* can trade now\. The other .* stay in your account\.$/)
  for (let attempt = 1; ; attempt++) {
    await restock(THIN)
    await openSwap()
    await pick("from", "SILT")
    await pick("to", symbolOf(THIN))
    const typed = (await read(THIN)).silt - ONE / 10n
    await amount(formatAmount(typed, 9).replace(/,/g, ""))
    await tab.waitForTimeout(3000)
    const box = modal.locator("input[type=checkbox]")
    // only where the book goes on past the cap: today's may end before it
    const isPast = (await box.count()) > 0
    if (isPast) {
      await box.scrollIntoViewIfNeeded()
      await box.check()
    }
    await says.waitFor()
    await says.scrollIntoViewIfNeeded()
    await shot(tab, "t42-20-thin-form")
    console.log(`     typed ${formatAmount(typed, 9)}: ${await says.innerText()}`)
    await reviewButton().click()
    if (isPast) await modal.getByText(/That is the worst price it could trade at/).waitFor()
    await says.waitFor()
    const r = await sign("thin", THIN)
    const signed = parseAmount(r.review.match(/max ([\d.,]+) SILT/)?.[1] ?? "0")
    check(
      "larger than the book: it signs less than was typed",
      signed > 0n && signed < typed,
      `signed ${formatAmount(signed, 9)}, spent ${formatAmount(r.before.silt - r.after.silt, 9)}`
    )
    await proof(r)
    // The market's bots may have moved their offers between the review and the block.
    if (r.after.offers.length && attempt < 6) {
      console.log("     the offers moved before it landed: cancel what waits and try again")
      await cancelLast("cancel-thin")
      continue
    }
    check("larger than the book: no open order", !r.after.offers.length)
    check(
      "larger than the book: it took what was signed and the fee",
      r.before.silt - r.after.silt < signed + ONE / 100n
    )
    return
  }
}

/** An own sell order is the best one on the thin book; then a buy goes past it. */
const ownOfferInTheWay = async () => {
  const name = symbolOf(THIN)
  const value = (p: { n: number; d: number }) => p.n / p.d
  let mine: State["offers"][number] | undefined
  let says = modal.getByText(/your sell order/)
  // The market's bots move their offers, so it may trade at once or not be the best any more.
  for (let attempt = 1; ; attempt++) {
    await restock(THIN)
    let { asks, bids } = await orderBook(client, THIN)
    // the buy before this one may have emptied the book: wait for the bots to offer again
    // dust counts as an offer, but the wallet rightly won't buy as little as that
    const onOffer = () =>
      asks.reduce((sum, l) => sum + (Number(l.amount) / 1e9) * value(l.price), 0)
    for (let i = 0; i < 60 && !(onOffer() > 0.3 && bids.length); i++) {
      await tab.waitForTimeout(5000)
      ;({ asks, bids } = await orderBook(client, THIN))
    }
    const price = value(bids[0].price) + (value(asks[0].price) - value(bids[0].price)) / 5
    await openSwap()
    await pick("from", name)
    await pick("to", "SILT")
    await modal.getByText("At my price").click()
    // the thin buy before this takes what the book has, so sell no more than the account holds
    const held = (await read(THIN)).alpha
    const sell = held < ONE / 200n ? (held / 1_000_000n) * 1_000_000n : ONE / 200n
    await amount(formatAmount(sell, 9))
    // four digits that count: two decimals put 0.011 on the best buy order, and it traded at once
    const decimals = Math.max(2, 3 - Math.floor(Math.log10(price)))
    await modal.locator("#swap-limit-input").fill(price.toFixed(decimals))
    await tab.waitForTimeout(4000)
    // between the offers can still be far from the last trade: then the form wants a tick (WB-4)
    await reviewAnyway()
    const placed = await sign("own-sell", THIN)
    await proof(placed)
    mine = placed.after.offers[0]
    if (mine) {
      await openSwap()
      await pick("from", "SILT")
      await pick("to", name)
      await amount("0.2")
      says = modal.getByText(new RegExp(`your sell order #${mine.id} .* come back to you`))
      const named = await says.waitFor({ timeout: 15_000 }).then(
        () => true,
        () => false
      )
      if (named) break
      console.log("     the offers moved, so the buy wouldn't reach it: cancel it and try again")
      await closeSwap()
      await cancelLast("cancel-own")
    }
    if (attempt === 4) break
  }
  check("own order: it rests on the book and the form names it", !!mine && !!(await says.count()))
  if (!mine || !(await says.count())) return
  const box = modal.locator("input[type=checkbox]")
  if (await box.count()) await box.check()
  await says.scrollIntoViewIfNeeded()
  await shot(tab, "t42-21-own-form")
  console.log(`     ${await says.innerText()}`)
  await reviewAnyway()
  await modal.getByTestId("review").waitFor()
  await says.waitFor()
  const r = await sign("own-buy", THIN)
  await proof(r)
  check("own order: the chain cancelled it", !r.after.offers.some((o) => o.id === mine.id))
  check(
    "own order: its alpha came back on top of what was bought",
    // others may have bought part of it first: what was left of it comes back
    r.after.alpha > r.before.alpha + (r.before.offers.find((o) => o.id === mine.id)?.amount ?? 0n)
  )
}

/**
 * Another account takes offers between the review and the block, so part of a trade now, or all
 * of it, waits on the book. It is cancelled from the result screen.
 */
const cancelTheRest = async (name: string, all: boolean) => {
  await restock(THIN)
  await openSwap()
  await pick("from", "SILT")
  await pick("to", symbolOf(THIN))
  await amount("1")
  await tab.waitForTimeout(3000)
  await reviewAnyway()
  await modal.getByTestId("review").waitFor()
  const r = await sign(name, THIN, {
    keepOpen: true,
    justBefore: async () => {
      // Everything up to this order's limit, or all but 0.4 SILT of it.
      const book = await orderBook(client, THIN)
      const limit = estimate(book, "Buy", ONE, true)?.limit
      if (!limit) throw new Error("The thin market has no offers now")
      const value = (p: { n: number; d: number }) => p.n / p.d
      const take = book.asks.filter((l) => value(l.price) <= value(limit))
      const cost =
        take.reduce((sum, l) => sum + (l.amount * BigInt(l.price.n)) / BigInt(l.price.d) + 1n, 0n) -
        (all ? 0n : (ONE * 4n) / 10n)
      await funderSend(
        `${name}: somebody else trades first`,
        placeOffer({
          netuid: THIN,
          side: "Buy",
          amount: cost,
          price: limit,
          rest: false,
        })
      )
    },
  })
  await proof(r)
  const [waits] = r.after.offers
  const button = modal.getByRole("button", { name: "Cancel the rest" })
  // On a live market others can take the rest before it is read here: then it was bought.
  const [, rest, limit] =
    r.said.match(/([\d.]+) SILT waits on the order book at 1 .+? = ([\d.]+) SILT/) ?? []
  const [, traded] = r.said.match(/You traded [\d.]+ SILT for ([\d.]+)/) ?? []
  const due = Number(traded ?? 0) + Number(rest) / Number(limit)
  const bought = Number(r.after.alpha + r.after.staked - r.before.alpha - r.before.staked) / 1e9
  // the rest can fill at a better price than its limit, so a little more can be bought (4.4.2 run:
  // 0.003010 bought against 0.003006 due): within 1%
  const isTaken = !waits && !!rest && Math.abs(bought - due) < due / 100
  if (isTaken) console.log(`     somebody took the rest: ${bought} bought, ${due} with the rest`)
  check(
    `${name}: Cancel the rest shows only when some rests`,
    (!!waits || isTaken) === !!(await button.count())
  )
  if (!waits) {
    await closeSwap()
    return false
  }
  // Others may have traded with it since its block: never more waits now than it said. It says it
  // with four decimals, rounded down.
  const told = parseAmount(r.said.match(/([\d.,]+) SILT waits on the order book at/)?.[1] ?? "0")
  check(
    `${name}: the result names what waits and its price`,
    told > 0n && waits.amount - told < parseAmount("0.0001") && told <= ONE,
    `${formatAmount(told, 9)} said, ${formatAmount(waits.amount, 9)} on the chain`
  )
  console.log(`     the aim was that ${all ? "nothing" : "part of it"} traded`)
  await button.click()
  const c = await sign(`${name}-cancel`, THIN)
  await proof(c)
  check(`${name}: the rest is cancelled and came back`, !c.after.offers.length)
  return true
}

// ---- the other results. The node is real; these answers of it are changed on the way. ----
const SYSTEM_EVENTS = "0x26aa394eea5630e07c48ae0c9558cef780d41e5e16056765bc8461851072c9d7"
const otherResults = async () => {
  let node: "as it is" | "keeps transactions" | "can't read events" = "as it is"
  await tab.routeWebSocket(/^wss:\/\/testnet-rpc\./, (ws) => {
    const server = ws.connectToServer()
    ws.onMessage((m) => {
      const { id, method, params } = JSON.parse(String(m))
      const answer = (x: object) => ws.send(JSON.stringify({ jsonrpc: "2.0", id, ...x }))
      // taken, but it never reaches a block
      if (node === "keeps transactions" && method === "author_submitAndWatchExtrinsic")
        answer({ result: "kept" })
      else if (node === "can't read events" && params?.[0] === SYSTEM_EVENTS)
        answer({ error: { code: 4003, message: "State already discarded" } })
      else server.send(m)
    })
  })
  await tab.reload()
  await tab.waitForTimeout(6000)

  const progress = modal.getByTestId("swap-progress")
  const reviewSmallBuy = async () => {
    await openSwap()
    await pick("from", "SILT")
    await pick("to", symbol)
    await amount("0.05")
    await tab.waitForTimeout(3000)
    await reviewButton().click()
    await modal.getByTestId("review").waitFor()
    await tab.locator("#swap-modal button:not([disabled])", { hasText: /^Swap$/ }).waitFor()
  }
  const confirm = () =>
    modal.getByRole("button", { name: /^(Swap|Place order|Cancel order)$/ }).click()
  const result = async (name: string, title: string, buttons: string[], timeout = 60_000) => {
    await progress.getByText(title, { exact: true }).waitFor({ timeout })
    await tab.waitForTimeout(2500)
    await shot(tab, `t42-30-${name}`)
    console.log(`     ${(await progress.innerText()).replace(/\n+/g, " | ")}`)
    const shown = await progress.getByRole("button").allInnerTexts()
    check(`${name}: buttons`, shown.join() === buttons.join(), shown.join(", "))
  }

  // ---- the network changes during a review ----
  await reviewSmallBuy()
  await dash.evaluate(() =>
    (globalThis as any).chrome.storage.local.set({
      siltNetwork: {
        id: "custom",
        name: "Another network",
        endpoint: "wss://testnet-rpc.siltnetwork.org/?another",
        genesis: null,
      },
    })
  )
  // The review holds the page on its network and says why it stops. netchange42.ts does the same on
  // the other screens, and for a change right after Confirm.
  await modal.getByText(/moved to another network since this was prepared/).waitFor()
  await tab.waitForTimeout(1500)
  await shot(tab, "t42-30-network-changed")
  check(
    "network change: the review stays, says so and can't be confirmed",
    (await modal.getByTestId("review").count()) === 1 &&
      !(await modal.getByRole("button", { name: /^(Swap|Place order|Cancel order)$/ }).count())
  )
  await dash.evaluate(() => (globalThis as any).chrome.storage.local.remove("siltNetwork"))
  await closeSwap()

  // ---- failed: somebody fills the order before its cancellation lands. Its order is found in
  // Swap before a token is picked. ----
  const { asks, bids } = await orderBook(client, THIN)
  const parts = (p: { n: number; d: number }) => Math.round((p.n * 10_000) / p.d)
  const price = { n: Math.round((4 * parts(asks[0].price) + parts(bids[0].price)) / 5), d: 10_000 }
  const size = ONE / 10n
  const bid = placeOffer({ netuid: THIN, side: "Buy", amount: size, price, rest: true })
  const r = await devSend(account.kp, bid)
  check("an open order to cancel", r.ok, r.ok ? r.hash : r.error)
  await tab.getByRole("button", { name: "Swap", exact: true }).first().click()
  const mine = modal.getByRole("button", { name: /My open orders/ })
  await mine.getByText("Open orders: 1").waitFor()
  await shot(tab, "t42-31-orders-before-a-token")
  await mine.click()
  await modal.getByTestId("open-order").waitFor()
  await shot(tab, "t42-32-orders-of-all-accounts")
  check("open orders show before a token is picked", true)
  await modal.getByTestId("open-order").getByRole("button", { name: "Cancel" }).click()
  await tab.locator("#swap-modal button:not([disabled])", { hasText: /^Cancel order$/ }).waitFor()
  await funderSend(
    "somebody sells into it first",
    placeOffer({
      netuid: THIN,
      side: "Sell",
      amount: (size * BigInt(price.d)) / BigInt(price.n) + 1_000_000n,
      price,
      rest: false,
    })
  )
  await confirm()
  await result("failed", "Transaction failed", ["Close"])
  await closeSwap()

  // ---- in a block, but the node can't say what happened ----
  await reviewSmallBuy()
  node = "can't read events"
  await confirm()
  await result("unread", "In a block, result not read", ["Close"], 300_000)
  node = "as it is"
  await closeSwap()

  // ---- it never lands: first unknown, then expired ----
  await reviewSmallBuy()
  node = "keeps transactions"
  await confirm()
  await result("unknown", "Sent, waiting for the result", ["Close"], 120_000)
  await result("expired", "Transaction expired", ["Close", "Start again"], 420_000)
  node = "as it is"
  await progress.getByRole("button", { name: "Start again" }).click()
  await reviewButton().waitFor()
  check("expired: Start again goes back to the form", true)
  await closeSwap()
}

try {
  if (ONLY === "states") await otherResults()
  else if (ONLY === "rest") {
    await cancelTheRest("rest-part", false)
    if (!process.env.PART) await cancelTheRest("rest-all", true)
  } else if (ONLY === "own") {
    // on a market the account can afford: it has to hold some alpha first
    await tradeNow("buy-first", async () => {
      await pick("from", "SILT")
      await pick("to", symbolOf(THIN))
      await amount("0.2")
    })
    await ownOfferInTheWay()
  } else if (ONLY === "audit") {
    await largerThanTheBook()
    await ownOfferInTheWay()
  } else await everything()
} catch (e) {
  check("the run", false, (e as Error).message)
  await shot(tab, "t42-failed")
}

async function everything() {
  let r = await tradeNow("buy", async () => {
    await shot(tab, "t42-02-empty")
    const all = await pick("from", "SILT")
    check("the picker lists SILT and the subnets' alpha", all.length > 1, all.join(", "))
    const targets = await pick("to", symbol)
    check("SILT can only go to alpha", !targets.includes("SILT"), targets.join(", "))
    await amount("0.3")
    check("no slippage setting or provider", !/slippage|provider/i.test(await modal.innerText()))
  })
  check("buy: alpha went up", r.after.alpha > r.before.alpha)
  check("buy: SILT went down", r.after.silt < r.before.silt)

  r = await tradeNow("sell", async () => {
    await pick("from", symbol)
    const back = await modal.locator("button[aria-haspopup=dialog]").nth(1).innerText()
    check("alpha can only go to SILT", /SILT/.test(back), back.replace(/\n/g, " "))
    await amount("0.1")
  })
  check("sell: alpha went down", r.after.alpha < r.before.alpha)
  check("sell: SILT went up", r.after.silt > r.before.silt)

  // ---- buy straight into stake, then sell from that stake ----
  r = await tradeNow("buy-staked", async () => {
    await pick("from", "SILT")
    await pick("to", symbol)
    await amount("0.2")
    await modal.getByRole("button", { name: "My unstaked balance" }).click()
    await modal
      .getByRole("option")
      .nth(1) // the first is the unstaked balance, then each validator by name
      .click()
  })
  check("buy into stake: the stake went up", r.after.staked > r.before.staked)
  check("buy into stake: free alpha didn't move", r.after.alpha === r.before.alpha)

  await untilFinal()
  r = await tradeNow("sell-staked", async () => {
    await pick("from", symbol)
    await modal.getByRole("button", { name: /^Unstaked / }).click()
    await modal
      .getByRole("option")
      .nth(1) // the first is the unstaked balance
      .click()
    await amount("0.05")
  })
  check("sell from stake: the stake went down", r.after.staked < r.before.staked)
  check("sell from stake: free alpha didn't move", r.after.alpha === r.before.alpha)
  check(
    "sell from stake: the review names the stake it comes from",
    /your stake with/.test(r.review) && !/no stake there/.test(r.review)
  )

  // ---- a limit order far below the market, then its cancellation ----
  await openSwap()
  await pick("from", "SILT")
  await pick("to", symbol)
  await modal.getByText("At my price").click()
  await amount("0.2")
  await modal.locator("#swap-limit-input").fill("0.01")
  await tab.waitForTimeout(4000)
  await shot(tab, "t42-05-limit-form")
  await reviewButton().click()
  r = await sign("limit")
  check("limit: the order rests on the book", r.after.offers.length === r.before.offers.length + 1)

  r = await cancelLast("cancel")
  check("cancel: its SILT and deposit came back", r.after.silt > r.before.silt)

  // ---- looked at, not signed: past the cap, and far from the last trade ----
  let capped: { netuid: number; side: "Buy" | "Sell" } | undefined
  let far: { netuid: number; amount: string } | undefined
  for (const s of list) {
    const [book, last] = [await orderBook(client, s.netuid), await lastPrice(client, s.netuid)]
    const near = estimate(book, "Buy", 10n ** 15n)
    if (!capped && near && (estimate(book, "Buy", 10n ** 15n, true)?.used ?? 0n) > near.used)
      capped = { netuid: s.netuid, side: "Buy" }
    const small = estimate(book, "Buy", ONE / 10n)
    if (!far && small && (versusLast(small, "Buy", last) ?? 0) > 0.05)
      far = { netuid: s.netuid, amount: "0.1" }
  }
  console.log(
    `     past the cap: ${capped && symbolOf(capped.netuid)}; far from the last trade: ${far && symbolOf(far.netuid)}`
  )
  const box = modal.locator("input[type=checkbox]")
  const reviewable = () => reviewButton().isEnabled()
  if (capped) {
    await openSwap()
    await pick("from", "SILT")
    await pick("to", symbolOf(capped.netuid))
    await amount("1000000")
    await modal.getByText(/can trade now within 5% of the best price/).waitFor()
    await box.scrollIntoViewIfNeeded()
    await shot(tab, "t42-09-capped")
    const got = await modal.getByTestId("estimate").innerText()
    await box.check()
    await tab.waitForTimeout(500)
    await shot(tab, "t42-10-any-price")
    check("the box goes past the cap", (await modal.getByTestId("estimate").innerText()) !== got)
    await amount("1000001")
    await tab.waitForTimeout(500)
    check("any change clears the box", !(await box.isChecked()))
    check("more than the account has can't be reviewed", !(await reviewable()))
    await closeSwap()
  } else console.log("skip no market has offers past the cap now")
  if (far) {
    await openSwap()
    await pick("from", "SILT")
    await pick("to", symbolOf(far.netuid))
    await amount(far.amount)
    await modal.getByText(/worse than the last trade/).waitFor()
    await box.scrollIntoViewIfNeeded()
    await shot(tab, "t42-11-far")
    check("far from the last trade: Review is off", !(await reviewable()))
    await box.check()
    await tab.waitForTimeout(500)
    check("and on once the box is ticked", await reviewable())
    await reviewButton().click()
    await modal.getByTestId("review").waitFor()
    await modal.getByText(/You chose to trade at any price/).waitFor()
    await tab.waitForTimeout(3000)
    await shot(tab, "t42-12-far-confirm")
    check("the confirm step says so", true)
    await closeSwap()
  } else console.log("skip no market is far from its last trade now")

  // ---- the dashboard opens the same modal ----
  await dash.goto(url("dashboard.html#/portfolio/tokens"))
  await dash.reload()
  await dash.waitForTimeout(7000)
  await dash.getByRole("button", { name: "Swap", exact: true }).first().click()
  await dash.locator("#swap-modal").getByText("Select token").first().waitFor()
  await dash.waitForTimeout(800)
  await shot(dash, "t42-13-dashboard")
  check("the dashboard's Swap button opens it", true)

  await largerThanTheBook()
  await ownOfferInTheWay()
  await cancelTheRest("rest-part", false)
  await cancelTheRest("rest-all", true)
}

// ---- everything goes back to the funder ----
try {
  for (const o of await offersOf(client, own)) await devSend(account.kp, cancelOffer(o.id))
  await giveBack(check, account)
  if (seller) {
    for (const o of await offersOf(client, seller.own)) await devSend(seller.kp, cancelOffer(o.id))
    await giveBack(check, seller)
  }
  console.log(`     the run cost the funder ${formatAmount(purseBefore - (await purse()), 9)} SILT`)
} catch (e) {
  check("give everything back", false, (e as Error).message)
}

const failed = await finish()
client.close()
console.log(failed ? `\n${failed} FAILED` : "\nall trading checks passed")
process.exit(failed ? 1 : 0)
