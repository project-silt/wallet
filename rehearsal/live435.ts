// W7's live checks on 4.3.5, with a throwaway account on a test network:
//  1. staking rewards that a site sent to another account, then to nobody: the approval warns, the
//     Stake window says so, and its own button sends them back to the stake (WB-6, WB-11);
//  2. an order a site changes so that it trades at once (WB-5);
//  3. an order at the user's own price, typed at 10 times the market: the form stops (WB-4).
// What was signed is composed here first and looked for in the block. Gives everything back.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=private-dir [SHOTS=dir] node live435.ts
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { giveBack, makeAccount, sendOrStop, untilFinal } from "./account42.ts"
import { client, funder } from "./devtx.ts"
import {
  bondAndNominate,
  cancelOffer,
  placeOffer,
  setPayee,
  stopAndUnbond,
  transferSilt,
} from "./lib/calls.ts"
import { alphaPositions, offersOf, orderBook, subnets } from "./lib/reads.ts"
import { stakingAccount, stakingChain, validators } from "./lib/staking.ts"
import { prepareTx, type SiltCall } from "./lib/tx.ts"
import { formatAmount, parseAmount } from "./lib/units.ts"
import { openWallet } from "./wallet.ts"

const MARKET = 2
const wallet = await openWallet("live435")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const account = await makeAccount(wallet, "Savings")
const { own, kp } = account
const flat = (s: string) => s.replace(/\s*\n+\s*/g, " | ")
const value = (p: { n: number; d: number }) => Number(p.n) / Number(p.d)

const onChain = async (callHex: string) => {
  let at = await client.call<string>("chain_getBlockHash", [])
  for (let i = 0; i < 40; i++) {
    const { block } = await client.call<any>("chain_getBlock", [at])
    if (block.extrinsics.some((x: string) => x.endsWith(callHex.slice(2))))
      return Number(block.header.number)
    at = block.header.parentHash
  }
}
/** Presses the button, waits for the one signature, and finds the call composed before. */
const signed = async (name: string, page: Page, button: string, call: SiltCall) => {
  const { callHex, nonce } = await prepareTx(client, own, call)
  await page.mouse.move(200, 300)
  await page.mouse.wheel(0, 5000)
  await page.waitForTimeout(800)
  await page.getByRole("button", { name: button, exact: true }).last().click()
  for (let i = 0; i < 60 && (await client.nonce(own)) === nonce; i++)
    await page.waitForTimeout(1000)
  await page.waitForTimeout(4000)
  await shot(page, `${name}-sent`)
  check(`${name}: signed once`, (await client.nonce(own)) === nonce + 1)
  const block = await onChain(callHex)
  check(`${name}: the block holds the call composed before`, !!block, `block ${block}, ${callHex}`)
}
const me = async () => stakingAccount(client, own, (await stakingChain(client)).activeEra)

try {
  await sendOrStop(
    check,
    "fund it",
    funder,
    transferSilt(own, parseAmount(process.env.FUND ?? "1.9"))
  )
  const chain = await stakingChain(client)
  const [{ stash }] = await validators(client, chain.activeEra)
  const stake = chain.minNominatorBond + 100_000_000n
  const rt = await client.runtime()
  await sendOrStop(check, "stake", kp, bondAndNominate(rt, stake, "Staked", [stash]))
  await untilFinal()

  // ---- the site ----
  const origin = "https://testnet.siltapp.io"
  await ctx.route(`${origin}/wallet-rehearsal-page`, (r) =>
    r.fulfill({ contentType: "text/html", body: "<!doctype html><title>site</title>" })
  )
  const site = await ctx.newPage()
  await site.goto(`${origin}/wallet-rehearsal-page`)
  const next = () => ctx.waitForEvent("page", { timeout: 20_000 })
  const coming = next()
  await site.evaluate(
    'void (window.enabling = window.injectedWeb3["silt-wallet"].enable("Rehearsal").then((i) => { window.injected = i }))'
  )
  const connect = await coming
  await connect.getByText("Savings", { exact: true }).click()
  await connect.getByRole("button", { name: /^Connect( \d+)?$/ }).click()
  await site.evaluate("window.enabling")
  const genesisHash = await client.genesisHash()
  const ask = async (name: string, pallet: string, method: string, args: object) => {
    const coming = next()
    await site.evaluate(
      `void window.injected.silt.submit(${JSON.stringify({ address: own, genesisHash, call: { pallet, method, args } })}, () => {}).catch(() => {})`
    )
    const w = await coming
    await w.setViewportSize({ width: 400, height: 630 })
    await w.getByTestId("review-details").waitFor()
    await w.waitForTimeout(4000)
    const said = flat(await w.locator("#main, main, #root").first().innerText())
    console.log(`     ${name}: ${said}`)
    await shot(w, `${name}-approval`)
    return { w, said }
  }

  // ---- 1. where the rewards go ----
  const dash = await ctx.newPage()
  await dash.setViewportSize({ width: 1440, height: 900 })
  const dialog = dash.locator("#StakingModalDialog")
  const stakeWindow = async () => {
    await dash.goto(url("dashboard.html#/portfolio/tokens/SILT"))
    await dash.reload()
    await dash.waitForTimeout(6000)
    await dash
      .locator(
        'button[aria-label="Stake"]:not([disabled]), button:has-text("Stake"), div.items-center.justify-end > div > button'
      )
      .first()
      .click()
    await dialog.getByTestId("rewards-to").waitFor()
    await dash.waitForTimeout(4000)
    return flat(await dialog.getByTestId("rewards-to").innerText())
  }
  const diverted = dialog.getByTestId("diverted-rewards")
  let row = await stakeWindow()
  await shot(dash, "payee-0-stake")
  check("everything fits without scrolling", !(await dialog.getByTestId("more-below").count()))
  check("the Stake window names the stake, without a warning", /Your stake/.test(row), row)
  check("no warning", !(await diverted.count()))
  check("unstaking is instant for who isn't a validator", /Instant/.test(await dialog.innerText()))

  for (const [name, payee, warns, shown] of [
    [
      "elsewhere",
      { Account: funder.ss58Address },
      /isn't one of your accounts/,
      funder.ss58Address,
    ],
    ["nobody", "None", /to nobody/, "nobody"],
  ] as const) {
    // 4.4.3 (W7 W443-2): a site can't send the rewards elsewhere; the wallet refuses it before any
    // window opens. The payee is then set from the account itself, as another wallet could.
    const asked = {
      address: own,
      genesisHash,
      call: { pallet: "Staking", method: "set_payee", args: { payee } },
    }
    const answer: string = await site.evaluate(
      `new Promise((done) => window.injected.silt.submit(${JSON.stringify(asked)}, (s) => { if (s && s.error) done(s.error.code + ": " + s.error.message) }).then((r) => done(JSON.stringify(r)), (e) => done(String(e && e.code ? e.code + ": " + e.message : e))))`
    )
    check(
      `${name}: a site can't set it`,
      /^BadArgs: Sites can only send staking rewards/.test(answer),
      answer
    )
    void warns
    await sendOrStop(check, `${name}: set from the account itself`, kp, setPayee(payee as any))
    await untilFinal()
    const now = (await me())?.payee
    check(`${name}: the chain has it`, now?.kind === (name === "nobody" ? "None" : "Account"))

    row = await stakeWindow()
    await shot(dash, `payee-${name}-stake-window`)
    const notice = (await diverted.count()) ? flat(await diverted.innerText()) : ""
    check(
      `${name}: the Stake window warns`,
      notice.includes(shown.slice(0, 5)),
      `${row}; ${notice}`
    )
    const button = await dialog.getByRole("button", { name: "Review", exact: true }).boundingBox()
    const frame = await dialog.boundingBox()
    check(
      `${name}: Review stays inside the window`,
      !!button && !!frame && button.y + button.height <= frame.y + frame.height
    )
    await diverted.getByRole("button", { name: "Send them to my stake again" }).click()
    await dialog.getByTestId("review-details").waitFor()
    // the review shows a spinner until its fee is in, which a slow testnet takes longer than 3 s for
    await dialog
      .getByTestId("review-details")
      .getByText(/stake/i)
      .first()
      .waitFor({ timeout: 30_000 })
      .catch(() => {})
    await dash.waitForTimeout(1000)
    const review = flat(await dialog.getByTestId("review-details").innerText())
    check(`${name}: the review says where they go now`, /stake/i.test(review), review)
    await shot(dash, `payee-${name}-back-review`)
    await signed(`payee-${name}-back`, dash, "Send rewards to my stake", setPayee("Staked"))
    const after = (await me())?.payee
    check(`${name}: the chain pays them to the stake again`, after?.kind === "Staked", after?.kind)
  }
  row = await stakeWindow()
  check("afterwards the Stake window is as before", /Your stake/.test(row), row)
  check("and has no warning", !(await diverted.count()))

  // ---- 2. a changed order that trades at once ----
  const book = await orderBook(client, MARKET)
  const [bid, askPrice] = [value(book.bids[0].price), value(book.asks[0].price)]
  const price = (v: number) => ({ n: Math.round(v * 10_000), d: 10_000 })
  const size = 200_000_000n
  await sendOrStop(
    check,
    "an order that waits",
    kp,
    placeOffer({ netuid: MARKET, side: "Buy", amount: size, price: price(bid / 2), rest: true })
  )
  await untilFinal()
  const [offer] = await offersOf(client, own)
  check("it rests on the book", !!offer, `#${offer?.id}`)
  const alpha = async () =>
    (await alphaPositions(client, own)).find((p) => p.netuid === MARKET)?.free ?? 0n
  const had = await alpha()
  const args = {
    offer_id: String(offer.id),
    new_amount: String(size),
    new_price: price(askPrice * 1.02),
  }
  const { w, said } = await ask("order-change", "OrderBook", "update_offer", args)
  check(
    "the review names the order and what it was",
    said.includes(String(offer.id)) && /Now/.test(said)
  )
  check("and what it becomes", /Changed to/.test(said))
  check("and that it trades at once", /trades? (now|at once)|can trade/i.test(said))
  await signed("order-change", w, "Approve", {
    pallet: "OrderBook",
    name: "update_offer",
    params: { offer_id: offer.id, new_amount: size, new_price: price(askPrice * 1.02) },
  })
  await w.close()
  const got = (await alpha()) - had
  check("it traded", got > 0n, `${formatAmount(got, 9)} bought`)

  // ---- 3. ten times the price ----
  const symbol = (await subnets(client)).find((s) => s.netuid === MARKET)?.symbol ?? "SN2"
  const tab = await ctx.newPage()
  await tab.setViewportSize({ width: 400, height: 600 })
  await tab.goto(url("popup.html#/portfolio"))
  await tab.waitForTimeout(8000)
  await tab.getByRole("button", { name: "Swap", exact: true }).first().click()
  const modal = tab.locator("#swap-modal")
  await modal.getByText("Select token").first().waitFor()
  for (const [i, name] of ["SILT", symbol].entries()) {
    await modal.locator("button[aria-haspopup=dialog]").nth(i).click()
    const picker = tab.locator("#swap-modal-token-picker")
    await picker.getByTestId("token-picker-row").first().waitFor()
    await picker.getByPlaceholder("Search by token").fill(name)
    await tab.waitForTimeout(700)
    await picker.getByTestId("picker-token-name").getByText(name, { exact: true }).first().click()
    await tab.waitForTimeout(800)
  }
  await modal.getByText("At my price").click()
  await modal.locator("#swap-amount-input").fill("0.2")
  const best = value((await orderBook(client, MARKET)).asks[0].price)
  const nonce = await client.nonce(own)
  await modal.locator("#swap-limit-input").fill((best * 10).toFixed(2))
  await tab.waitForTimeout(5000)
  const form = flat(await modal.innerText())
  console.log(`     ten times: ${form}`)
  const box = modal.locator("input[type=checkbox]")
  const review = modal.getByRole("button", { name: "Review", exact: true })
  check("ten times: the form says how much worse it is", /\d+% worse/.test(form))
  check("ten times: it asks for a tick", (await box.count()) === 1 && !(await box.isChecked()))
  check("ten times: no review before the tick", !(await review.isEnabled()))
  await box.scrollIntoViewIfNeeded()
  await shot(tab, "ten-times")
  await modal.locator("#swap-limit-input").fill((best * 0.5).toFixed(2))
  await tab.waitForTimeout(4000)
  check("half the price: no tick asked", !(await box.count()) && (await review.isEnabled()))
  await shot(tab, "half-price")
  check("ten times: nothing was signed", (await client.nonce(own)) === nonce)
} catch (e) {
  check("it ran to the end", false, String(e))
  for (const [i, p] of ctx.pages().entries()) await shot(p, `stopped-${i}`).catch(() => {})
} finally {
  for (const o of await offersOf(client, own))
    await sendOrStop(check, "cancel the order", kp, cancelOffer(o.id))
  const s = await me()
  if (s?.active)
    await sendOrStop(check, "unstake", kp, stopAndUnbond(await client.runtime(), s.active))
  await giveBack(check, account)
}
const failed = await finish()
client.close()
console.log(failed ? `\n${failed} FAILED` : "\nall live checks passed")
process.exit(failed ? 1 : 0)
