// Registers one subnet for real on a test network, through the 4.2 wallet's own form, and looks
// at the new subnet in the dashboard. The price (about 2.6 SILT when written) is burned and the
// price doubles for everyone, so run it only when that is meant: REGISTER=yes. It stops unless the
// funder would keep LEAVE SILT (default 10). The phrase stays in KEEP, as it owns the subnet.
// With NETUID and that phrase in KEEP it registers nothing and only looks at that subnet again.
//
//   REGISTER=yes CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=dir [SHOTS=dir]
//   node register42.ts
import { readFileSync } from "node:fs"
import { giveBack, makeAccount, sendOrStop } from "./account42.ts"
import { client, funder } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { registration, siltBalance } from "./lib/reads.ts"
import { formatAmount, parseAmount } from "./lib/units.ts"
import { openRegisterSubnet, openWallet } from "./wallet.ts"

const TEST_GENESIS = "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534"
let netuid = process.env.NETUID ? Number(process.env.NETUID) : undefined
if (netuid === undefined && process.env.REGISTER !== "yes")
  throw new Error("Set REGISTER=yes to burn the price")
if ((await client.genesisHash()) !== TEST_GENESIS) throw new Error("Only on the Silt testnet")
const state = async (item: string) =>
  String(await client.storage("SubtensorModule", item, [netuid]))
const silt = async (a: string) => (await siltBalance(client, a)).free
const netuids = async () =>
  (await client.storageMap<boolean>("SubtensorModule", "NetworksAdded"))
    .filter(([, on]) => on)
    .map(([k]) => Number([k].flat()[0]))
    .sort((a, b) => a - b)

const wallet = await openWallet("register42")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const account = await makeAccount(
  wallet,
  "Subnet owner",
  netuid === undefined
    ? undefined
    : readFileSync(`${process.env.KEEP}/throwaway-${await state("SubnetOwner")}.phrase`, "utf8")
)
const { tab, own } = account

const register = async () => {
  const { cost } = await registration(client)
  const has = await silt(funder.ss58Address)
  const extra = parseAmount("0.2")
  console.log(
    `the funder holds ${formatAmount(has, 9)} SILT; a subnet costs ${formatAmount(cost, 9)}`
  )
  if (has < cost + extra + parseAmount(process.env.LEAVE ?? "10"))
    throw new Error("The funder can't pay and keep enough")

  await sendOrStop(check, "fund it", funder, transferSilt(own, cost + extra))

  await tab.goto(url("dashboard.html#/bittensor/subnets"))
  await tab.reload()
  await tab
    .getByLabel(/^View subnet/)
    .first()
    .waitFor()
  await openRegisterSubnet(tab, url)
  await tab.getByText("Price now").waitFor()
  await tab.waitForTimeout(3000)
  await shot(tab, "r42-1-form")
  await tab.getByRole("button", { name: "Review", exact: true, disabled: false }).click()
  await tab.getByTestId("review-title").waitFor()
  await tab.waitForTimeout(2000)
  await shot(tab, "r42-2-review")
  const review = await tab.getByTestId("review-details").innerText()
  console.log(
    `     ${await tab.getByTestId("review-title").innerText()}: ${review.replace(/\n+/g, " / ")}`
  )
  check("the review names the test network", /test SILT, no value/.test(review))
  const before = { nonce: await client.nonce(own), silt: await silt(own), netuids: await netuids() }
  await tab
    .locator("button:not([disabled])", { hasText: /^Register$/ })
    .last()
    .click()
  const step = tab.getByTestId("tx-progress")
  await step.waitFor()
  const ok = await step
    .getByText("Success", { exact: true })
    .waitFor({ timeout: 90_000 })
    .then(
      () => true,
      () => false
    )
  await shot(tab, "r42-3-result")
  check("the registration lands", ok, await step.getByTestId("tx-hash").innerText())
  await step.getByRole("button", { name: "Close" }).click()
  const after = { nonce: await client.nonce(own), silt: await silt(own), netuids: await netuids() }
  const fresh = after.netuids.filter((n) => !before.netuids.includes(n))
  check("signed once", after.nonce === before.nonce + 1, `nonce ${before.nonce} → ${after.nonce}`)
  check("there is one new subnet", fresh.length === 1, `netuid ${fresh.join()}`)
  console.log(`     it took ${formatAmount(before.silt - after.silt, 9)} SILT, fee included`)

  netuid = fresh[0]
}
if (netuid === undefined) await register()

if (netuid !== undefined) {
  check("its owner is the account", (await state("SubnetOwner")) === own)
  const hotkey = await state("SubnetOwnerHotkey")
  console.log(
    `     owner hotkey ${hotkey}; staking ${(await state("SubtokenEnabled")) === "true" ? "open" : "opens when its owner starts it (start_call)"}`
  )
  await tab.waitForTimeout(15_000)
  await tab.goto(url(`dashboard.html#/bittensor/subnets/${netuid}`))
  await tab.reload()
  await tab.getByRole("tab", { name: "Validators" }).click()
  await tab.getByTestId("token-picker-row").first().waitFor()
  await tab.waitForTimeout(2000)
  await shot(tab, "r42-4-validators")
  const row = (await tab.getByTestId("token-picker-row").first().innerText()).replace(/\s+/g, " ")
  check(
    "its owner hotkey is listed, with its stake",
    /\b0 SN/.test(row) && /Subnet owner/.test(row),
    row
  )
  await tab.getByTestId("token-picker-row").first().click()
  await tab.waitForTimeout(3000)
  await shot(tab, "r42-5-stake")
}

await giveBack(check, account, true)
const failed = await finish()
client.close()
console.log(failed ? `\n${failed} FAILED` : "\nthe registration went through")
process.exit(failed ? 1 : 0)
