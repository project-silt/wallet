// The buy and sell panel on a subnet's page (4.2), in the built extension on a test network. It
// looks at every state of the panel; with SIGN=1 it also buys, buys into stake, sells free alpha
// and sells from stake, with the account's open orders and the Activity entry before and after.
// Moves 0.6 SILT and 0.1 SILT of alpha from FUNDER_SEED and gives back the rest.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=dir [SIGN=1] [MARKET=2] [SHOTS=dir] node panel42.ts
import { fund, giveBack, makeAccount, untilFinal } from "./account42.ts"
import { client, devSend } from "./devtx.ts"
import { cancelOffer } from "./lib/calls.ts"
import { toHex } from "./lib/client.ts"
import { alphaPositions, offersOf, siltBalance } from "./lib/reads.ts"
import { formatAmount } from "./lib/units.ts"
import { openWallet } from "./wallet.ts"

const MARKET = Number(process.env.MARKET ?? 2)
process.env.FUND ??= "0.6"
process.env.BUY ??= "0.1"
const wallet = await openWallet("panel42")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const account = await makeAccount(wallet, "Trader")
const { own, tab: dash } = account
await fund(check, own, MARKET)

const read = async () => {
  const [silt, positions, offers] = await Promise.all([
    siltBalance(client, own),
    alphaPositions(client, own),
    offersOf(client, own),
  ])
  const p = positions.find((x) => x.netuid === MARKET)
  return {
    silt: silt.free,
    free: p?.free ?? 0n,
    staked: p?.staked.reduce((s, x) => s + x.amount, 0n) ?? 0n,
    offers,
  }
}
type State = Awaited<ReturnType<typeof read>>
const text = (s: State) =>
  `${formatAmount(s.silt, 9)} SILT, ${formatAmount(s.free, 9)} free, ${formatAmount(s.staked, 9)} staked, open orders: ${s.offers.map((o) => `#${o.id}`).join() || "none"}`
const activity = () =>
  dash.evaluate(async (who) => {
    const all = (await (globalThis as any).chrome.storage.local.get("siltActivity")).siltActivity
    return JSON.stringify(all?.[who]?.[0])
  }, own)

const page = await ctx.newPage()
await page.setViewportSize({ width: 1440, height: 1300 })

// The testnet's minimum nomination is 0, so the line about a small leftover needs this answer.
const rt = await client.runtime()
const minimumKey = toHex(rt.storageKey("SubtensorModule", "NominatorMinRequiredStake", []))
let raised = false
await page.routeWebSocket(/^wss:\/\/testnet-rpc\./, (ws) => {
  const server = ws.connectToServer()
  ws.onMessage((m) => {
    const { id, method, params } = JSON.parse(String(m))
    if (raised && method === "state_getStorage" && params?.[0] === minimumKey)
      // a u64 of 10^9: a thousand times the chain's minimum stake
      ws.send(JSON.stringify({ jsonrpc: "2.0", id, result: "0x00ca9a3b00000000" }))
    else server.send(m)
  })
})

const open = async (tab: "Buy" | "Sell") => {
  await page.goto(url(`dashboard.html#/bittensor/subnets/${MARKET}`))
  await page.reload()
  await page.getByRole("tab", { name: "My positions" }).waitFor()
  await page.getByRole("tab", { name: tab, exact: true }).click()
  await page.locator(`#tao-swap-${tab.toLowerCase()}-tab`).waitFor()
  await page.waitForTimeout(5000)
}
const panel = (tab: "buy" | "sell") => page.locator(`#tao-swap-${tab}-tab`)
const modal = page.locator("#tao-swap-confirm-modal")
const review = async (tab: "buy" | "sell", amount: string, name: string) => {
  await panel(tab).getByTestId("panel-amount").fill(amount)
  await page.waitForTimeout(3000)
  await shot(page, `p42-${name}-form`)
  await panel(tab)
    .getByRole("button", { name: tab === "buy" ? "Buy" : "Sell", exact: true })
    .click()
  await modal.getByTestId("review").waitFor()
  await modal.getByText("test SILT, no value").waitFor()
  await modal
    .getByTestId("review-fee")
    .getByText(/up to [\d.]+ SILT/)
    .waitFor()
  await page.waitForTimeout(1500)
  await shot(page, `p42-${name}-review`)
  console.log(`     ${(await modal.innerText()).replace(/\n+/g, " | ")}`)
}
const sign = async (name: string) => {
  const before = await read()
  await page
    .locator("#tao-swap-confirm-modal button:not([disabled])", {
      hasText: /^(Buy|Sell|Cancel order)$/,
    })
    .click()
  const progress = modal.getByTestId("swap-progress")
  await progress.getByText(/block #/).waitFor({ timeout: 120_000 })
  await page.waitForTimeout(2500)
  await shot(page, `p42-${name}-result`)
  const after = await read()
  const link = await progress.getByRole("link").first().getAttribute("href")
  console.log(`     ${(await progress.innerText()).replace(/\n+/g, " | ")}`)
  console.log(`     tx ${link?.match(/0x[0-9a-f]{64}/)?.[0]}`)
  console.log(`     before: ${text(before)}`)
  console.log(`     after:  ${text(after)}`)
  console.log(`     Activity: ${await activity()}`)
  const rest = progress.getByRole("button", { name: "Cancel the rest" })
  if (await rest.count()) {
    await rest.click()
    await page.waitForTimeout(4000)
    await sign(`${name}-cancel`)
  } else {
    await progress.getByRole("button", { name: "Close" }).click()
    await progress.waitFor({ state: "detached" })
  }
  return { before, after }
}
const stakeWithSomeone = async () => {
  await panel("buy").getByRole("button", { name: "My unstaked balance" }).click()
  const picker = page.locator("#select-validator-picker-modal")
  await picker.getByText("Select validator").waitFor()
  await page.waitForTimeout(3000)
  await shot(page, "p42-validators")
  await picker
    .locator("button")
    .filter({ hasText: /…|\.\.\./ })
    .first()
    .click()
  await panel("buy").getByRole("button", { name: "My unstaked balance" }).waitFor()
}

try {
  await open("Buy")
  await shot(page, "p42-buy-empty")
  check(
    "no slippage, shield or foreign unit",
    !/slippage|shield|talisman|TAO\b|τ|\$/i.test(await panel("buy").innerText())
  )
  await panel("buy").getByTestId("panel-amount").fill("99")
  await page.waitForTimeout(1500)
  await shot(page, "p42-buy-too-much")
  check(
    "more than the account has can't be reviewed",
    !(await panel("buy").getByRole("button", { name: "Buy", exact: true }).isEnabled())
  )
  await review("buy", "0.15", "buy")
  if (process.env.SIGN) {
    const r = await sign("buy")
    check("buy: alpha went up", r.after.free > r.before.free && r.after.silt < r.before.silt)
  } else await modal.getByRole("button").first().click()

  await open("Buy")
  await stakeWithSomeone()
  await review("buy", "0.15", "buy-staked")
  if (process.env.SIGN) {
    const r = await sign("buy-staked")
    check("buy into stake: the stake went up", r.after.staked > r.before.staked)
  } else await modal.getByRole("button").first().click()

  await open("Sell")
  await review("sell", "0.04", "sell")
  if (process.env.SIGN) {
    let r = await sign("sell")
    // The price can move before the block: the order waits, sign() cancelled it. Once more then.
    for (let i = 0; i < 5 && r.after.offers.length; i++) {
      check(
        "sell: nothing traded, so it waits on the book with the tokens set aside",
        r.after.free < r.before.free && (await read()).free === r.before.free
      )
      await open("Sell")
      await review("sell", "0.04", "sell")
      r = await sign("sell")
    }
    check("sell: alpha went down", r.after.free < r.before.free && r.after.silt > r.before.silt)

    await untilFinal()
    await open("Sell")
    await panel("sell").getByRole("button", { name: "Not staked" }).click()
    const picker = page.locator("#swap-sell-position-picker-modal")
    await picker.getByText("Select position").waitFor()
    await page.waitForTimeout(1000)
    await shot(page, "p42-positions")
    await picker
      .locator("button")
      .filter({ hasText: "ORCA" })
      .filter({ hasNotText: "Not staked" })
      .first()
      .click()
    raised = true
    await review("sell", "0.03", "sell-staked-leftover")
    check(
      "sell from stake: the line about a small leftover",
      !!(await modal.getByText(/below the network's minimum of/).count())
    )
    raised = false
    await modal.getByRole("button").first().click()
    await page.waitForTimeout(1000)
    await review("sell", "0.03", "sell-staked")
    check("and not when there is none", !(await modal.getByText(/network's minimum/).count()))
    const said = await modal.getByTestId("review").innerText()
    check(
      "sell from stake: the review names the stake it comes from",
      /your stake with/.test(said) && !/no stake there/.test(said)
    )
    const s = await sign("sell-staked")
    check("sell from stake: the stake went down", s.after.staked < s.before.staked)
    check("sell from stake: free alpha didn't move", s.after.free === s.before.free)
  } else await modal.getByRole("button").first().click()
} catch (e) {
  check("the run", false, (e as Error).message)
  await shot(page, "p42-failed")
}

try {
  for (const o of await offersOf(client, own)) await devSend(account.kp, cancelOffer(o.id))
  await giveBack(check, account)
} catch (e) {
  check("give everything back", false, (e as Error).message)
}
const failed = await finish()
client.close()
console.log(failed ? `\n${failed} FAILED` : "\nall panel checks passed")
process.exit(failed ? 1 : 0)
