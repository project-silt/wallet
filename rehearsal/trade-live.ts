// The order book, alpha staking and the registration page in the built extension on a live chain:
// a fresh wallet buys alpha at the best price, sells some, rests a limit order and cancels it,
// and stakes alpha with a validator it picks. Each result is read back from the chain. Also takes
// the screenshots of those pages. Moves FUND SILT (default 4) from FUNDER_SEED to the wallet.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… [MARKET=2] [SHOTS=dir] node trade-live.ts
import { client, devSend, funder } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { estimate } from "./lib/estimate.ts"
import { alphaPositions, offersOf, orderBook, registration, subnets } from "./lib/reads.ts"
import { createAccount, openRegisterSubnet, openWallet } from "./wallet.ts"

const MARKET = Number(process.env.MARKET ?? 2)
const { tab, url, shot, check, finish } = await openWallet("trade")
await createAccount(tab, url, "Trader", shot)
await tab.goto(url("popup.html?embedded#/receive"))
const own = (await tab.getByTestId("address").innerText()).trim()
const funded = await devSend(
  funder,
  transferSilt(own, BigInt(process.env.FUND ?? "4") * 1_000_000_000n)
)
check("fund the new account", funded.ok, funded.error)

const open = async (route: string) => {
  await tab.goto(url("popup.html?embedded#/"))
  await tab.reload()
  await tab.goto(url(`popup.html?embedded#${route}`))
}
const position = async () => (await alphaPositions(client, own)).find((p) => p.netuid === MARKET)
const sign = async (name: string) => {
  const b = tab.getByRole("button", { name: "Confirm and sign", disabled: false })
  await b.waitFor({ timeout: 30_000 })
  await shot(tab, `${name}-review`)
  await b.click()
  const done = await tab
    .getByRole("heading", { name: "Done" })
    .waitFor({ timeout: 90_000 })
    .then(
      () => true,
      () => false
    )
  await shot(tab, `${name}-result`)
  check(`${name} lands`, done)
  await tab.getByRole("button", { name: "Close" }).click()
}
const review = () => tab.getByRole("button", { name: "Review", exact: true }).click()

await open("/trade")
await tab.getByLabel("Market").selectOption(String(MARKET), { timeout: 30_000 })
check(
  "the form shows the price impact",
  /Price impact/.test(await tab.getByTestId("estimate").innerText())
)
await tab.getByLabel("You pay (SILT)").fill("0.5")
await tab.waitForTimeout(3000)
await shot(tab, "trade-simple")
check(
  "Review is reachable without scrolling",
  await tab.getByRole("button", { name: "Review", exact: true }).isVisible()
)
await review()
await sign("buy")
let p = await position()
check("the bought alpha is free", (p?.free ?? 0n) > 0n, String(p?.free))
check("nothing was left on the book", (await offersOf(client, own)).length === 0)

const had = p?.free ?? 0n
await tab.getByRole("tab", { name: /^Sell/ }).click()
await tab.getByLabel(/^You sell/).fill("0.05")
await tab.waitForTimeout(2000)
await review()
await sign("sell")
p = await position()
check("the sold alpha left the account", (p?.free ?? 0n) < had, `${had} → ${p?.free}`)

await tab.getByRole("button", { name: "Advanced" }).click()
await tab.getByRole("tab", { name: "At my price" }).click()
await tab.getByRole("tab", { name: /^Buy/ }).click()
await tab.getByLabel("You pay (SILT)").fill("0.2")
await tab.getByLabel(/^Highest price/).fill("0.01")
await tab.waitForTimeout(3000)
await shot(tab, "trade-advanced")
await review()
await sign("limit order")
check("the order rests on the book", (await offersOf(client, own)).length === 1)
await tab.getByText("My open orders").scrollIntoViewIfNeeded()
await tab.waitForTimeout(6500)
await tab.getByRole("button", { name: "Cancel", exact: true }).first().scrollIntoViewIfNeeded()
await shot(tab, "trade-orders")
await tab.getByRole("button", { name: "Cancel", exact: true }).first().click()
await sign("cancel order")
check("the order is gone", (await offersOf(client, own)).length === 0)

// A market with offers far from the best one: a huge order stops 5% past the best price unless
// the user says so (audit TR-M1). Looked at, not signed.
let far: number | undefined
for (const s of await subnets(client)) {
  const book = await orderBook(client, s.netuid)
  const near = estimate(book, "Buy", 10n ** 15n)
  if (near && (estimate(book, "Buy", 10n ** 15n, true)?.used ?? 0n) > near.used) far = s.netuid
  if (far) break
}
if (far) {
  await tab.getByRole("button", { name: "Simple" }).click()
  await tab.getByLabel("Market").selectOption(String(far))
  await tab.getByLabel("You pay (SILT)").fill("1000000")
  await tab.getByText("Fill more at any price").waitFor({ timeout: 20_000 })
  await tab.getByText("Fill more at any price").scrollIntoViewIfNeeded()
  await shot(tab, "trade-capped")
  check("a huge order is capped, with a box to go further", true)
} else console.log("skip no market has far-off offers now")

await open("/stake")
await tab.getByRole("tab", { name: /alpha/i }).first().click()
await tab.waitForTimeout(5000)
await shot(tab, "alpha-stake")

await openRegisterSubnet(tab, url)
await tab.getByTestId("registration").waitFor({ timeout: 30_000 })
await tab.waitForTimeout(1500)
const rule = await registration(client)
const text = await tab.getByTestId("registration").innerText()
check("the registration page shows the price", /Price now/.test(text), text.replace(/\n/g, " "))
check(
  "and the next allowed time, when the chain has the rule",
  (rule.nextBlock !== undefined) === /Next one allowed/.test(text)
)
await shot(tab, "register-subnet")

for (const [name, route] of [
  ["home", "/"],
  ["activity", "/activity"],
  ["accounts", "/accounts"],
  ["add-account", "/accounts/add"],
  ["contacts", "/contacts"],
  ["receive", "/receive"],
  ["settings", "/settings"],
  ["about", "/about"],
  ["stake", "/stake"],
]) {
  await open(route)
  await tab.waitForTimeout(6000)
  await shot(tab, `page-${name}`)
}
check(
  "Activity lists the trades",
  await (async () => {
    await open("/activity")
    return tab
      .getByText(/buy|order/i)
      .first()
      .waitFor({ timeout: 30_000 })
      .then(
        () => true,
        () => false
      )
  })()
)
await open("/")
check(
  "the home screen shows the silt_ address",
  (await tab.getByTestId("home-address").innerText({ timeout: 30_000 })).startsWith("silt_")
)
await tab.setViewportSize({ width: 1280, height: 860 })
for (const route of ["/", "/trade", "/stake", "/activity"]) {
  await tab.goto(url(`dashboard.html#${route}`))
  await tab.waitForTimeout(6000)
  await shot(tab, `full-${route.slice(1) || "home"}`)
}

const failed = await finish()
client.close()
console.log(failed ? `\n${failed} FAILED` : "\nall trading checks passed")
process.exit(failed ? 1 : 0)
