// The order book and alpha on a Silt v2 chain that has asks on some subnet (the testnet after its
// first epoch, or a seeded dev chain): with a throwaway wallet funded from FUNDER_SEED, buy alpha by
// taking the best asks, place a resting limit sell and cancel it, unstake and restake alpha, and send
// free alpha. Checks the chain after each step; fails on any failed check or page error.
//
//   FUNDER_SEED=… [NETUID=n] [FUND=20] EP=wss://… CHROMIUM=… node trade.ts
import { mkdirSync, rmSync } from "node:fs"
import { type BrowserContext, chromium, type Page } from "../node_modules/playwright-core/index.mjs"
import { client, devSend, funder } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { alphaPositions, offersOf, orderBook, siltBalance, subnets } from "./lib/reads.ts"

const EXT =
  process.env.EXT ?? new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname
const OUT = process.env.OUT ?? new URL("./screenshots-trade", import.meta.url).pathname
const PROFILE = new URL("./.chrome-profile-trade", import.meta.url).pathname
const NODE = process.env.EP ?? "ws://127.0.0.1:29981"
const PASSWORD = "test-wallet-password"
const G = 1_000_000_000n
// Small enough for the visible asks to fill it all, so nothing rests on the book.
const SPEND = process.env.SPEND ?? "0.3"

rmSync(PROFILE, { recursive: true, force: true })
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

let n = 0
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-${name}.png` })
}
const settle = (page: Page, text: string | RegExp, timeout = 60_000) =>
  page.getByText(text).first().waitFor({ timeout })
const results: [string, boolean][] = []
const check = (name: string, ok: boolean, detail: unknown = "") => {
  results.push([name, ok])
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail, (_k, v) => (typeof v === "bigint" ? v.toString() : v))}`}`
  )
}
const fmt = (x: bigint, places = 4) => {
  const s = (Number(x) / 1e9).toFixed(places)
  return s.replace(/\.?0+$/, "")
}

// ---- the subnet to trade on: NETUID, or the one with the most asks ----
let netuid = Number(process.env.NETUID ?? 0)
if (!netuid) {
  let best = 0n
  for (const s of await subnets(client)) {
    if (s.netuid === 0) continue
    const asks = (await orderBook(client, s.netuid)).asks.reduce((a, l) => a + l.amount, 0n)
    if (asks > best) [best, netuid] = [asks, s.netuid]
  }
}
const book = await orderBook(client, netuid)
check(`subnet ${netuid} has asks on the book`, book.asks.length > 0, book)
if (!book.asks.length) process.exit(1)
const bestAsk = book.asks[0].price.n / book.asks[0].price.d

const ctx: BrowserContext = await chromium.launchPersistentContext(PROFILE, {
  executablePath: process.env.CHROMIUM,
  headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  viewport: { width: 1180, height: 900 },
})
let [sw] = ctx.serviceWorkers()
sw ??= await ctx.waitForEvent("serviceworker")
const url = (p: string) => `chrome-extension://${new URL(sw.url()).host}/${p}`
const errors: string[] = []
ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`)))
const onFatal = async (e: unknown) => {
  console.log("FAIL ", String(e).split("\n")[0])
  for (const [i, p] of ctx.pages().entries())
    await p.screenshot({ path: `${OUT}/zz-failure-${i}.png` }).catch(() => {})
  process.exit(1)
}
process.on("unhandledRejection", onFatal)
process.on("uncaughtException", onFatal)
const confirm = async (page: Page) => {
  await page.getByRole("button", { name: "Confirm and sign" }).click()
  await settle(page, "Done. The transaction is in a block.", 90_000)
  await page.getByRole("button", { name: "Close" }).click()
}

// ---- wallet with one fresh v2 account ----
const tab = await ctx.newPage()
for (const p of ctx.pages()) if (p !== tab) await p.close()
await tab.goto(url("onboarding.html"))
await tab.getByRole("button", { name: "Create a new account" }).click()
await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
await tab.getByLabel("Confirm password").fill(PASSWORD)
await tab.getByRole("button", { name: "Continue" }).click()
await tab.getByRole("heading", { name: "Your recovery phrase" }).waitFor()
const words = (await tab.locator("[data-testid=phrase] li").allInnerTexts()).map((t) =>
  t.replace(/^\d+\.\s*/, "").trim()
)
await tab.getByRole("button", { name: "I wrote them down" }).click()
for (const label of await tab
  .locator("label span")
  .filter({ hasText: /^Word \d+$/ })
  .allInnerTexts())
  await tab
    .getByLabel(label, { exact: true })
    .fill(words[Number(label.trim().replace(/^Word\s+/i, "")) - 1])
await tab.getByRole("button", { name: "Continue" }).click()
await tab.getByLabel("Name").fill("Trader")
await tab.getByRole("button", { name: "Create account" }).click()
await settle(tab, "Your wallet is ready")
await tab.goto(url("dashboard.html#/settings"))
await tab.getByLabel("Chain").selectOption("local")
await tab.getByLabel("Node address").fill(NODE)
await tab.getByRole("button", { name: "Save network" }).click()
await settle(tab, /spec \d+/)
await tab.goto(url("dashboard.html#/receive"))
const address = (await tab.getByTestId("address").innerText()).trim()
const r0 = await devSend(funder, transferSilt(address, BigInt(process.env.FUND ?? "20") * G))
console.log(`account ${address}`)
check("funded the account from FUNDER_SEED", r0.ok, r0.error)

// ---- buy alpha by taking the best asks ----
await tab.goto(url("dashboard.html#/trade"))
await tab.getByLabel("Market").selectOption(String(netuid))
await settle(tab, /^Size /)
await shot(tab, "order-book")
await tab.getByRole("tab", { name: "Take best offers" }).click()
await tab.getByLabel("Spend (SILT)").fill(SPEND)
await tab.getByRole("button", { name: "Review order" }).click()
await tab.getByText("Network fee").waitFor()
await tab.waitForTimeout(1500)
await shot(tab, "buy-review")
const silt0 = (await siltBalance(client, address)).free
await confirm(tab)
const pos1 = (await alphaPositions(client, address)).find((p) => p.netuid === netuid)
const got = (pos1?.stakedTotal ?? 0n) + (pos1?.free ?? 0n)
check(`bought alpha on SN${netuid}`, got > 0n, pos1)
check(
  "the take filled in full (no bid left resting)",
  !(await offersOf(client, address)).some((o) => o.netuid === netuid && o.side === "Buy"),
  await offersOf(client, address)
)
const spent = silt0 - (await siltBalance(client, address)).free
check(
  `spent about ${SPEND} SILT`,
  spent > 0n && spent <= BigInt(Number(SPEND) * 1e9) + G / 10n,
  spent
)

// ---- resting limit sell well above the best ask, then cancel it ----
const sellAmt = (pos1?.stakedTotal ?? 0n) / 4n
const sellPrice = (bestAsk * 10).toPrecision(3)
await tab.getByRole("tab", { name: /^Sell / }).click()
await tab.getByRole("tab", { name: "Limit" }).click()
await tab.getByLabel("Sell from").selectOption({ index: 1 })
await tab.getByLabel(/^Sell \(/).fill(fmt(sellAmt))
await tab.getByLabel(/^Price \(SILT per /).fill(sellPrice)
await shot(tab, "limit-sell")
await tab.getByRole("button", { name: "Review order" }).click()
await tab.waitForTimeout(1500)
await shot(tab, "limit-sell-review")
await confirm(tab)
let offers = await offersOf(client, address)
check(
  "the limit sell rests on the book",
  offers.some((o) => o.netuid === netuid && o.side === "Sell"),
  offers
)
await tab.getByText(`My orders on SN${netuid}`).scrollIntoViewIfNeeded()
await shot(tab, "my-orders")
await tab.getByRole("button", { name: "Cancel" }).last().click()
await tab.waitForTimeout(1500)
await shot(tab, "cancel-review")
await confirm(tab)
offers = await offersOf(client, address)
check("cancel removed it", !offers.some((o) => o.netuid === netuid && o.side === "Sell"), offers)

// ---- unstake some alpha to free, then stake part of it back ----
const pos2 = (await alphaPositions(client, address)).find((p) => p.netuid === netuid)!
const unstakeAmt = pos2.stakedTotal / 3n
await tab.goto(url("dashboard.html#/stake"))
await tab.getByRole("tab", { name: "Alpha" }).click()
await tab.getByRole("tab", { name: "Unstake" }).click()
await tab.getByLabel("Subnet").selectOption(String(netuid))
await tab.getByLabel(/^Amount \(/).fill(fmt(unstakeAmt))
await tab.getByRole("button", { name: "Review" }).click()
await tab.waitForTimeout(1500)
await shot(tab, "alpha-unstake-review")
await confirm(tab)
const pos3 = (await alphaPositions(client, address)).find((p) => p.netuid === netuid)!
check("unstaked alpha is free", pos3.free > pos2.free, { before: pos2, after: pos3 })
await tab.getByRole("tab", { name: "Stake", exact: true }).click()
await tab.getByLabel(/^Amount \(/).fill(fmt(pos3.free / 3n))
await tab.getByRole("button", { name: "Review" }).click()
await tab.waitForTimeout(1500)
await confirm(tab)
const pos4 = (await alphaPositions(client, address)).find((p) => p.netuid === netuid)!
check("staked part of it back", pos4.stakedTotal > pos3.stakedTotal, { before: pos3, after: pos4 })

// ---- send free alpha back to the funder ----
const sendAmt = pos4.free / 2n
await tab.goto(url("dashboard.html#/send"))
await tab.getByLabel("Asset").selectOption(String(netuid))
await tab.getByLabel("To").fill(funder.ss58Address)
await tab.getByLabel("Amount").fill(fmt(sendAmt))
await tab.getByRole("button", { name: "Review" }).click()
await tab.waitForTimeout(1500)
await shot(tab, "send-alpha-review")
await confirm(tab)
const pos5 = (await alphaPositions(client, address)).find((p) => p.netuid === netuid)!
check("sent free alpha", pos5.free < pos4.free, { before: pos4, after: pos5 })

// ---- portfolio with alpha ----
await tab.goto(url("dashboard.html#/"))
await settle(tab, `SN${netuid}`)
await shot(tab, "portfolio-with-alpha")

check("no page errors", errors.length === 0, errors)
await ctx.close()
client.close()
const failed = results.filter(([, ok]) => !ok)
console.log(`${results.length - failed.length}/${results.length} passed. Screenshots: ${OUT}`)
process.exit(failed.length ? 1 : 0)
