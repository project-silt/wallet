// 4.4 (W7, step 3): after unselecting a subnet validator, Stake can't be reviewed, and the form
// doesn't pick one again by itself. A throwaway testnet account gets a little SILT and alpha from
// the testnet funder (FUND and BUY SILT, default 0.1 each), so Review is really enabled first. Nothing
// is staked or signed by the wallet. Everything goes back to the funder at the end. The throwaway's
// address and every transfer hash are logged. Testnet only.
//
//   CHROMIUM=… EP=wss://testnet-rpc.siltnetwork.org FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=dir EXT=dir
//   [MARKET=2] [SHOTS=dir] node unselect44.ts
import { fund, giveBack, makeAccount } from "./account42.ts"
import { client } from "./devtx.ts"
import { chooseTestnet, openWallet } from "./wallet.ts"

const TESTNET = "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534"
const MARKET = Number(process.env.MARKET ?? 2)

const genesis = await client.call<string>("chain_getBlockHash", [0])
if (genesis !== TESTNET) throw new Error(`not the testnet: ${genesis}`)

const wallet = await openWallet("unselect44")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const account = await makeAccount(wallet, "Unselect")
const { own, tab } = account
console.log(`     throwaway ${own}`)
let failed = 0
try {
  await chooseTestnet(tab, url)
  const bought = await fund(check, own, MARKET)
  check("the throwaway holds alpha", bought > 0n, String(bought))

  await tab.goto(url(`dashboard.html#/bittensor/subnets/${MARKET}`))
  await tab.reload()
  await tab.getByRole("tab", { name: "My positions" }).waitFor()
  await tab.getByTestId("subnet-position").first().waitFor({ timeout: 90_000 })
  await tab
    .getByTestId("subnet-position")
    .getByRole("button", { name: "Stake", exact: true })
    .first()
    .click()
  await tab.getByTestId("available-alpha").waitFor()
  const validator = tab.getByTestId("validator-button")
  const review = tab.getByRole("button", { name: "Review", exact: true })

  // 1. a validator (picked by the form) and an amount: Review is enabled
  await validator.filter({ hasNotText: /^Validator$/ }).waitFor({ timeout: 60_000 })
  const picked = (await validator.innerText()).trim()
  await tab.locator("[inputmode=decimal]").last().fill("0.01")
  await tab.waitForTimeout(3000)
  check("1. with a validator and an amount, Review is enabled", await review.isEnabled(), picked)
  await shot(tab, "u44-1-enabled")

  // 2. choose the same validator again: unselected, Review disabled
  await validator.click()
  await tab.getByTestId("token-picker-row").first().waitFor()
  await tab.getByTestId("token-picker-row").filter({ hasText: picked }).first().click()
  await review.waitFor()
  await tab.waitForTimeout(1000)
  check(
    "2. unselected: the button says Validator and Review is disabled",
    (await validator.innerText()).trim() === "Validator" && (await review.isDisabled()),
    (await validator.innerText()).trim()
  )
  await shot(tab, "u44-2-unselected")

  // 3. time for any automatic pick: none comes
  await tab.waitForTimeout(10_000)
  check(
    "3. 10 s later: still unselected, Review still disabled",
    (await validator.innerText()).trim() === "Validator" && (await review.isDisabled()),
    (await validator.innerText()).trim()
  )

  // 4. a forced click doesn't reach the review
  await review.click({ force: true }).catch(() => {})
  await tab.waitForTimeout(2000)
  check(
    "4. a forced click on Review doesn't open the review",
    (await tab.getByTestId("review-details").count()) === 0
  )
  await shot(tab, "u44-4-no-review")
} catch (e) {
  failed++
  console.log(`FAIL stopped: ${String(e).split("\n")[0]}`)
} finally {
  await giveBack(check, account)
}
process.exit(failed + (await finish()))
