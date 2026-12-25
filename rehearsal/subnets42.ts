// Alpha staking, the subnet dashboard and the registration form in the built 4.2 extension on a
// test network. The funder buys a little alpha and gives it to a throwaway account, which stakes
// some, unstakes it and stakes it with a hotkey nobody had staked with, all through the wallet's
// own screens, with chain reads before and after. Then every dashboard page, and the same pages
// with the network cut off. The registration stops at a review the account can't pay for. Moves
// FUND SILT and BUY SILT of alpha (default 0.1 each) from FUNDER_SEED, and gives back the rest.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=dir [MARKET=2] [SHOTS=dir] node subnets42.ts
import { fund, giveBack, makeAccount } from "./account42.ts"
import { client, devSend } from "./devtx.ts"
import { stakeAlpha, unstakeAlpha } from "./lib/calls.ts"
import { alphaPositions, registration, siltBalance, subnets as subnetList } from "./lib/reads.ts"
import { formatAmount } from "./lib/units.ts"
import { openRegisterSubnet, openWallet } from "./wallet.ts"

const MARKET = Number(process.env.MARKET ?? 2)
const wallet = await openWallet("subnets42")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)

const account = await makeAccount(wallet, "Staker")
const { tab, own } = account
const bought = await fund(check, own, MARKET)
const alphaOf = async (address: string) => {
  const p = (await alphaPositions(client, address)).find((x) => x.netuid === MARKET)
  return { free: p?.free ?? 0n, staked: p?.staked ?? [] }
}

const read = async () => {
  const [silt, alpha] = await Promise.all([siltBalance(client, own), alphaOf(own)])
  return {
    silt: silt.free,
    free: alpha.free,
    staked: alpha.staked.reduce((sum, s) => sum + s.amount, 0n),
    hotkeys: alpha.staked.map((s) => s.hotkey),
  }
}
type State = Awaited<ReturnType<typeof read>>
const text = (s: State) =>
  `${formatAmount(s.silt, 9)} SILT, ${formatAmount(s.free, 9)} free, ${formatAmount(s.staked, 9)} staked with ${s.hotkeys.join(",") || "no one"}`

// ---- the dashboard ----
const subnets = async () => {
  await tab.goto(url("dashboard.html#/bittensor/subnets"))
  await tab.reload()
  await tab.getByText("Total balance").waitFor()
}
await subnets()
await tab.waitForTimeout(12_000)
await shot(tab, "s42-01-subnets")
const list = await tab.locator("main, #main").first().innerText()
check("the subnets are listed", (await tab.getByLabel(/^View subnet/).count()) > 5)
check("no borrowed unit is shown", !/TAO\b|τ|\$/.test(list))
for (const p of ["1D", "1M", "1W"]) {
  await tab
    .getByRole("button", { name: p, exact: true })
    .or(tab.getByRole("tab", { name: p }))
    .first()
    .click()
  await tab.waitForTimeout(2500)
  await shot(tab, `s42-02-subnets-${p}`)
}

const subnetPage = async () => {
  await tab.goto(url(`dashboard.html#/bittensor/subnets/${MARKET}`))
  await tab.reload()
  await tab.getByRole("tab", { name: "My positions" }).waitFor()
  await tab.getByTestId("subnet-position").first().waitFor()
}

/** review, sign and read the chain before and after */
const sign = async (name: string, button: string) => {
  const before = await read()
  await tab.getByRole("button", { name: "Review", exact: true, disabled: false }).click()
  await tab.getByTestId("review-title").waitFor()
  const details = await tab.getByTestId("review-details").innerText()
  check(`${name}: the review names the test network`, /test SILT, no value/.test(details))
  const b = tab.locator("button:not([disabled])", { hasText: new RegExp(`^${button}$`) }).last()
  await tab.waitForTimeout(1500)
  await b.waitFor()
  await shot(tab, `s42-${name}-review`)
  console.log(
    `     ${(await tab.getByTestId("review-title").innerText()).trim()}: ${details.replace(/\n+/g, " / ")}`
  )
  await b.click()
  await tab.getByTestId("tx-progress").waitFor()
  await shot(tab, `s42-${name}-sent`)
  const landed = await tab
    .getByTestId("tx-progress")
    .getByText("Success", { exact: true })
    .waitFor({ timeout: 90_000 })
    .then(
      () => true,
      () => false
    )
  await shot(tab, `s42-${name}-result`)
  const hash = await tab
    .getByTestId("tx-hash")
    .innerText()
    .catch(() => "no hash")
  const after = await read()
  check(`${name} lands`, landed, hash)
  console.log(`     before ${text(before)}\n     after  ${text(after)}`)
  await tab.getByRole("button", { name: "Close", exact: true }).click()
  return { before, after }
}
const amount = (v: string) => tab.locator("[inputmode=decimal]").last().fill(v)

await subnetPage()
await tab.waitForTimeout(6000)
await shot(tab, "s42-03-subnet")
await tab.getByRole("tab", { name: "Validators" }).click()
await tab.waitForTimeout(3000)
await shot(tab, "s42-04-validators")
await tab.getByRole("tab", { name: "My positions" }).click()

// ---- stake ----
const openStake = () =>
  tab
    .getByTestId("subnet-position")
    .getByRole("button", { name: "Stake", exact: true })
    .first()
    .click()
const openUnstake = () =>
  tab
    .getByTestId("subnet-position")
    .getByRole("button", { name: "Unstake", exact: true })
    .first()
    .click()
await openStake()
await tab.getByTestId("available-alpha").waitFor()
await tab.waitForTimeout(3000)
await amount("999999")
await tab.waitForTimeout(1000)
check(
  "too much alpha can't be reviewed",
  await tab.getByRole("button", { name: "Review", exact: true }).isDisabled()
)
await shot(tab, "s42-05-stake-too-much")
const min = BigInt(String(await client.constant("SubtensorModule", "InitialMinStake")))
await amount(formatAmount(min - 1n, 9))
await tab.getByText("The network takes no less than").waitFor()
await shot(tab, "s42-05-stake-too-little")
check(
  "less than the chain takes can't be reviewed",
  await tab.getByRole("button", { name: "Review", exact: true }).isDisabled(),
  await tab.getByText("The network takes no less than").innerText()
)
const half = bought / 2n
await amount(formatAmount(half, 9))
await tab.waitForTimeout(3000)
await shot(tab, "s42-06-stake-form")
const staked = await sign("stake", "Stake")
check(
  "the alpha is staked",
  staked.before.free - staked.after.free === half && staked.after.staked > 0n
)

// ---- unstake everything, then stake again: the only way to another validator ----
await subnetPage()
await tab.getByTestId("subnet-position").nth(1).waitFor({ timeout: 60_000 })
await openUnstake()
await tab.waitForTimeout(4000)
await tab.getByRole("button", { name: "Max", exact: true }).click()
await tab.waitForTimeout(3000)
await shot(tab, "s42-07-unstake-form")
const unstaked = await sign("unstake", "Unstake")
check(
  "no stake is left",
  unstaked.after.staked === 0n && unstaked.after.free > unstaked.before.free
)

// ---- the first stake on a registered hotkey that has none ----
const stakeOn = async (hotkey: string) =>
  BigInt(
    String((await client.storage("SubtensorModule", "TotalHotkeyAlpha", [hotkey, MARKET])) ?? 0)
  )
const registered = (await client.storageMap<string>("SubtensorModule", "Keys", [MARKET])).map(
  ([, hotkey]) => String(hotkey)
)
const ownerHotkey = String(await client.storage("SubtensorModule", "SubnetOwnerHotkey", [MARKET]))
let empty = ""
for (const h of registered) if (!empty && (await stakeOn(h)) === 0n) empty = h
console.log(
  `     ${registered.length} hotkeys are registered on SN${MARKET}; its owner's is ${ownerHotkey}`
)
await subnetPage()
await openStake()
await tab.waitForTimeout(4000)
await tab
  .getByRole("button", { name: /…|\.\.\./ })
  .last()
  .click()
await tab.getByPlaceholder("Search validators").last().waitFor()
await tab.waitForTimeout(4000)
await shot(tab, "s42-07-picker")
if (empty) {
  await tab.getByPlaceholder("Search validators").last().fill(empty)
  await tab.waitForTimeout(1500)
  await shot(tab, "s42-07-picker-empty")
  const row = tab.getByTestId("token-picker-row").last()
  const label = (await row.innerText()).replace(/\s+/g, " ")
  check("a registered hotkey without stake is listed, with 0", /(^| )0 SN/.test(label), label)
  await row.click()
} else {
  console.log(`skip every hotkey registered on SN${MARKET} has stake`)
  await tab.getByTestId("token-picker-row").first().click()
}
await tab.waitForTimeout(1500)
await tab.getByRole("button", { name: "Max", exact: true }).click()
await tab.waitForTimeout(3000)
const again = await sign("first-stake", "Stake")
check("all of it is staked again", again.after.free === 0n && again.after.staked > 0n)
if (empty)
  check(
    "with the hotkey that had none",
    again.after.hotkeys.join() === empty && (await stakeOn(empty)) > 0n,
    `${empty}: 0 → ${formatAmount(await stakeOn(empty), 9)}`
  )

// ---- the portfolio's buttons, in both windows ----
await tab.goto(url("dashboard.html#/portfolio/tokens"))
await tab.waitForTimeout(9000)
await shot(tab, "s42-08-portfolio")
const symbol = (await subnetList(client)).find((x) => x.netuid === Number(MARKET))?.symbol ?? ""
await tab.goto(url(`dashboard.html#/portfolio/tokens/${symbol}`))
await tab.waitForTimeout(6000)
await shot(tab, "s42-09-asset")
const popup = await ctx.newPage()
await popup.setViewportSize({ width: 400, height: 600 })
await popup.goto(url(`popup.html#/portfolio/tokens/${symbol}`))
await popup.waitForTimeout(8000)
await shot(popup, "s42-10-popup-asset")
const toolbar = popup.getByRole("button", { name: "Dashboard" }).locator("xpath=..")
await toolbar.getByRole("button").first().click()
await popup.getByTestId("available-alpha").waitFor()
await popup.waitForTimeout(4000)
await shot(popup, "s42-10-popup-stake")
check("the popup opens the staking form", await popup.getByText("Available balance").isVisible())
await popup.close()

await tab.goto(url("dashboard.html#/tx-history"))
await tab.waitForTimeout(5000)
await shot(tab, "s42-10-activity")
const activity = await tab.evaluate(() => document.body.innerText)
check("Activity lists the three, once each", (activity.match(/Confirmed/g) ?? []).length === 3)

// ---- registration: looked at, never signed ----
await subnets()
await openRegisterSubnet(tab, url)
await tab.getByText("Price now").waitFor()
await tab.waitForTimeout(3000)
await shot(tab, "s42-11-register")
const rule = await registration(client)
const card = await tab.getByTestId("registration").innerText()
check("the registration shows the price", /Price now/.test(card), card.replace(/\n+/g, " "))
check(
  "and when the next one is allowed, if the chain says",
  (rule.nextBlock !== undefined) === /Next one allowed/.test(card)
)
const nonce = await client.nonce(own)
await tab.getByRole("button", { name: "Review", exact: true }).click()
await tab.getByText("Not enough SILT for this and its fee.").waitFor()
await tab.waitForTimeout(1500)
await shot(tab, "s42-11-register-review")
check(
  "an account that can't pay is stopped at the review",
  await tab.getByRole("button", { name: "Register", exact: true }).isDisabled(),
  `${formatAmount((await siltBalance(client, own)).free, 9)} SILT against ${formatAmount(rule.cost, 9)}`
)
check("and nothing was signed", (await client.nonce(own)) === nonce, `nonce ${nonce}`)

// ---- the chain and the indexer out of reach: nothing may read as zero or empty ----
await ctx.setOffline(true)
await tab.goto(url(`dashboard.html#/bittensor/subnets`))
await tab.reload()
await tab.waitForTimeout(25_000)
await shot(tab, "s42-12-offline-subnets")
const offline = await tab.evaluate(() => document.body.innerText)
check("offline, no zero balance is claimed", !/Total balance\s*0/.test(offline))
check("offline, it doesn't say there are no subnets", !/There are no subnets/.test(offline))
await tab.goto(url(`dashboard.html#/bittensor/subnets/${MARKET}`))
await tab.reload()
await tab.waitForTimeout(20_000)
await shot(tab, "s42-13-offline-subnet")
check(
  "offline, a subnet's page says so",
  /couldn't be read/.test(await tab.evaluate(() => document.body.innerText))
)
await ctx.setOffline(false)

// ---- the minimum the form shows is the chain's own, asked with the script's client ----
const { staked: held } = await alphaOf(own)
const unstakeSome = await devSend(account.kp, unstakeAlpha(held[0].hotkey, MARKET, min * 3n))
check("take some alpha out again", unstakeSome.ok, unstakeSome.error)
const below = await devSend(account.kp, stakeAlpha(held[0].hotkey, MARKET, min - 1n))
check("a grain less than the minimum is refused", !below.ok, below.error)
const least = await devSend(account.kp, stakeAlpha(held[0].hotkey, MARKET, min))
check("the minimum is taken", least.ok, least.error)

await giveBack(check, account)
const failed = await finish()
client.close()
console.log(failed ? `\n${failed} FAILED` : "\nall subnet checks passed")
process.exit(failed ? 1 : 0)
