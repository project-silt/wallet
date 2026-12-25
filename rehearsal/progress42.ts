// The progress step for results a live chain won't give on demand (failed, unread, unknown and
// expired), a registration's review and success, and the line about a stake too small to stay. Needs EXT, a build from wxt.stub.config.ts, so nothing in the wallet is signed or sent.
//
//   EXT=<stub build> CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=dir [SHOTS=dir]
//   node progress42.ts
import { fund, giveBack, makeAccount, sendOrStop } from "./account42.ts"
import { client, funder } from "./devtx.ts"
import { stakeAlpha, transferSilt } from "./lib/calls.ts"
import { alphaPositions, registration } from "./lib/reads.ts"
import { formatAmount, parseAmount } from "./lib/units.ts"
import { openRegisterSubnet, openWallet } from "./wallet.ts"

const MARKET = Number(process.env.MARKET ?? 2)
const wallet = await openWallet("progress42")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const account = await makeAccount(wallet, "Stubbed")
const { tab, own } = account
await fund(check, own, MARKET)

const hash = `0x${"5b".repeat(32)}`
const CASES: [string, object, string, RegExp, string[]][] = [
  [
    "failed",
    {
      status: "failed",
      hash,
      outcome: {
        ok: false,
        hash,
        blockNumber: 1234,
        blockHash: hash,
        error: "Stake amount is too low. (AmountTooLow)",
        events: [],
      },
    },
    "Failure",
    /Stake amount is too low\. \(AmountTooLow\)/,
    ["Close"],
  ],
  [
    "unread",
    { status: "unread", hash, blockNumber: 1234, blockHash: hash },
    "In a block, result not read",
    /couldn't read whether it succeeded[\s\S]*block #1234/,
    ["Close"],
  ],
  [
    "unknown",
    {
      status: "unknown",
      hash,
      sent: { hash, xt: "0x00", signer: own, genesis: "0x00", title: "", from: 1, until: 2 },
    },
    "Sent, waiting for the result",
    /Don't send it again/,
    ["Close"],
  ],
  ["expired", { status: "expired", hash }, "Expired", /Nothing happened/, ["Close", "Start again"]],
]
const nonce = await client.nonce(own)
for (const [name, stub, title, text, buttons] of CASES) {
  await tab.goto(url(`dashboard.html#/bittensor/subnets/${MARKET}`))
  await tab.evaluate((s: string) => localStorage.setItem("siltStub", s), JSON.stringify(stub))
  await tab.reload()
  await tab.getByTestId("subnet-position").getByRole("button", { name: "Stake" }).first().click()
  await tab.waitForTimeout(3000)
  await tab.getByRole("button", { name: "Max", exact: true }).click()
  await tab.getByRole("button", { name: "Review", exact: true, disabled: false }).click()
  await tab.getByTestId("review-title").waitFor()
  await tab.waitForTimeout(1500)
  await tab
    .locator("button:not([disabled])", { hasText: /^Stake$/ })
    .last()
    .click()
  const step = tab.getByTestId("tx-progress")
  await step.getByText(title, { exact: true }).waitFor()
  // an unknown result is looked up again every 6 seconds: it must still be there after that
  await tab.waitForTimeout(8000)
  await shot(tab, `p42-${name}`)
  const shown = await step.innerText()
  check(`${name}: says so`, shown.includes(title) && text.test(shown), shown.replace(/\n+/g, " / "))
  check(`${name}: shows the hash`, shown.includes(hash))
  const offered = (await step.getByRole("button").allInnerTexts()).map((b) => b.trim())
  check(`${name}: offers only ${buttons.join(", ")}`, offered.join() === buttons.join())
  if (name === "expired") {
    await step.getByRole("button", { name: "Start again" }).click()
    await tab.getByTestId("review-title").waitFor()
    check("expired: starting again is a new review", true)
  }
}

// ---- a registration: its warning before paying, and again when it is done ----
const { cost } = await registration(client)
await sendOrStop(check, "lend it the price", funder, transferSilt(own, cost + parseAmount("0.1")))
const events = [{ pallet: "SubtensorModule", name: "NetworkAdded", fields: [99, 1] }]
const outcome = { ok: true, hash, blockNumber: 1234, blockHash: hash, events }
await tab.goto(url("dashboard.html#/bittensor/subnets"))
await tab.evaluate(
  (s: string) => localStorage.setItem("siltStub", s),
  JSON.stringify({ status: "in-block", hash, outcome })
)
await tab.reload()
await openRegisterSubnet(tab, url)
await tab.getByText("Price now").waitFor()
await tab.getByRole("button", { name: "Review", exact: true, disabled: false }).click()
await tab.getByTestId("review-title").waitFor()
await tab.waitForTimeout(2000)
const notice = tab.getByTestId("subnet-start-notice")
await shot(tab, "p42-register-review")
const warning = await notice.innerText()
check(
  "the review says what is still to do, and how",
  /doesn't start it/.test(warning) &&
    /isn't refunded/.test(warning) &&
    /siltcli hparams start --netuid .* --network silt-testnet/.test(warning),
  warning.replace(/\n+/g, " / ")
)
await tab
  .locator("button:not([disabled])", { hasText: /^Register$/ })
  .last()
  .click()
await tab.getByTestId("tx-progress").getByText("Success", { exact: true }).waitFor()
await tab.waitForTimeout(3000)
await shot(tab, "p42-register-success")
check(
  "and the success step again, with the new number",
  /siltcli hparams start --netuid 99 --network silt-testnet/.test(await notice.innerText())
)

// ---- the rest of a stake: below, at and without a minimum, and when it can't be read ----
check("the wallet signed nothing", (await client.nonce(own)) === nonce)
const place = async () => (await alphaPositions(client, own)).find((p) => p.netuid === MARKET)
const hotkey = String(await client.storage("SubtensorModule", "SubnetOwnerHotkey", [MARKET]))
await sendOrStop(
  check,
  "stake for it",
  account.kp,
  stakeAlpha(hotkey, MARKET, (await place())?.free ?? 0n)
)
const staked = (await place())?.staked[0].amount ?? 0n
const review = async (factor: string, leave: bigint, name: string) => {
  await tab.goto(url(`dashboard.html#/bittensor/subnets/${MARKET}`))
  await tab.evaluate((f: string) => localStorage.setItem("siltStubFactor", f), factor)
  await tab.reload()
  await tab.getByTestId("subnet-position").getByRole("button", { name: "Unstake" }).first().click()
  await tab.waitForTimeout(3000)
  await tab
    .locator("[inputmode=decimal]")
    .last()
    .fill(formatAmount(staked - leave, 9))
  await tab.getByRole("button", { name: "Review", exact: true, disabled: false }).click()
  await tab
    .locator("button:not([disabled])", { hasText: /^Unstake$/ })
    .last()
    .waitFor()
  await tab.waitForTimeout(1500)
  await shot(tab, `p42-leftover-${name}`)
  const line = tab.getByTestId("review-leftover")
  return (await line.count()) ? line.innerText() : ""
}
// twice the minimum stake of 0.002
const below = await review("2000000", parseAmount("0.0015"), "below")
check(
  "a rest below the minimum is told",
  below.startsWith("This leaves 0.0015 SN2, below the network's minimum of 0.004 SN2."),
  below
)
check("not one at the minimum", (await review("2000000", parseAmount("0.004"), "at")) === "")
check("not without a minimum", (await review("0", parseAmount("0.0015"), "none")) === "")
const unread = await review("unreadable", parseAmount("0.0015"), "unread")
check("one that can't be read is told too", /couldn't read/.test(unread), unread)
check("the wallet signed nothing here either", (await client.nonce(own)) === nonce + 1)

// ---- numbers the wallet can't decode: said so, and the pages still work ----
await tab.evaluate(() => {
  localStorage.removeItem("siltStubFactor")
  localStorage.setItem("siltStubUnreadable", "1")
})
await tab.goto(url("dashboard.html#/bittensor/subnets"))
await tab.reload()
await tab
  .getByLabel(/^View subnet/)
  .first()
  .waitFor()
await tab.waitForTimeout(12_000)
await shot(tab, "p42-unreadable-subnets")
const rowText = (
  await tab
    .getByLabel(/^View subnet/)
    .nth(1)
    .innerText()
).replace(/\s+/g, " ")
check(
  "unreadable: the subnets are still listed, with no false 0",
  !/ 0 (SN|SILT)/.test(rowText.replace(/0 SN\d+ 0\.00 SILT/, "")),
  rowText
)
await tab.goto(url(`dashboard.html#/bittensor/subnets/${MARKET}`))
await tab.getByRole("tab", { name: "Validators" }).click()
await tab.waitForTimeout(8000)
await shot(tab, "p42-unreadable-validators")
check(
  "unreadable: no validator is shown with 0 stake",
  !/\b0 SN/.test((await tab.getByTestId("token-picker-row").allInnerTexts()).join())
)
await tab.getByRole("tab", { name: "My positions" }).click()
await tab.getByTestId("subnet-position").getByRole("button", { name: "Unstake" }).first().click()
await tab.waitForTimeout(8000)
await shot(tab, "p42-unreadable-unstake")
const available = await tab.getByTestId("available-alpha").innerText()
check("unreadable: the lock isn't taken for none", /Couldn't be read/.test(available), available)

await giveBack(check, account)
const failed = await finish()
client.close()
console.log(failed ? `\n${failed} FAILED` : "\nall progress checks passed")
process.exit(failed ? 1 : 0)
