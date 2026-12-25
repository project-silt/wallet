// Two limits of the launch runtime that the wallet counts on (W7's conditions before publishing):
//  1. payouts: how many fit in one transaction. A private chain can't finish a 24-hour reward round,
//     so nothing is due there; but the chain weighs a transaction before it runs, and refuses one
//     that is too big ("exhausts resources") whatever is due. The wallet sends at most 2.
//  2. Send Max in the real wallet: it goes through, and the minimum balance stays.
//
//   EP=… CODE_SHA256=… SPEC=… EXT=<package> KEEP=… SHOTS=… CHROMIUM=… node limits436.ts
//   ONLY=payouts: part 1 without sending anything
import { createHash } from "node:crypto"
import { giveBack, makeAccount, sendOrStop } from "./account42.ts"
import { client, devSend, funder } from "./devtx.ts"
import { payoutMany, transferSilt } from "./lib/calls.ts"
import { concatBytes, fromHex, toHex } from "./lib/client.ts"
import { siltBalance } from "./lib/reads.ts"
import { assembleTx, prepareTx } from "./lib/tx.ts"
import { parseAmount } from "./lib/units.ts"
import { openCustomNode, openWallet } from "./wallet.ts"

const { CODE_SHA256, SPEC, ONLY, EP } = process.env
const code = (await client.call("state_getStorage", ["0x3a636f6465"])) as string
const sha = createHash("sha256")
  .update(Buffer.from(code.slice(2), "hex"))
  .digest("hex")
const version = (await client.call("state_getRuntimeVersion", [])) as { specVersion: number }
console.log(`     runtime ${sha}, spec ${version.specVersion}`)
if (sha !== CODE_SHA256 || String(version.specVersion) !== SPEC)
  throw new Error("not the runtime asked for (CODE_SHA256, SPEC)")

let failed = 0
const say = (what: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`)
  if (!ok) failed++
}

// ---- 1. payouts ----
const rt = await client.runtime()
const batch = (n: number) =>
  payoutMany(
    rt,
    Array.from({ length: n }, (_, era) => ({ validator: funder.ss58Address, era, page: 0 }))
  )
/** What the chain's own check says of a signed transaction, without sending it. */
const verdict = async (n: number) => {
  const tx = await prepareTx(client, funder.ss58Address, batch(n))
  const [xt] = await assembleTx(client, tx, funder.signHashed(tx.payload))
  const at = await client.call<string>("chain_getBlockHash", [])
  // from outside, then the transaction, then the block
  const args = toHex(concatBytes(new Uint8Array([2]), xt, fromHex(at)))
  const out = await client.call<string>("state_call", [
    "TaggedTransactionQueue_validate_transaction",
    args,
    at,
  ])
  if (out.startsWith("0x00")) return "fits"
  return out === "0x010006" ? "too big" : `refused ${out}`
}
let most = 1
for (let n = 2; n <= 16; n++) {
  const v = await verdict(n)
  console.log(`     ${n} payouts in one transaction: ${v}`)
  if (v !== "fits") {
    say("more than that are refused only for their size", v === "too big", v)
    break
  }
  most = n
}
say("the wallet's 2 payouts fit in one transaction", most >= 2, `at most ${most} fit`)
if (ONLY === "payouts") process.exit(failed ? 1 : 0)

const two = await devSend(funder, batch(2))
say(
  "2 payouts get into a block; nothing is due on this chain, so they end in the staking pallet's own error",
  !two.ok && /Staking|Era|Stash|Reward|Claimed/i.test(two.error ?? ""),
  `${two.hash}: ${two.error}`
)

// ---- 2. Send Max ----
const wallet = await openWallet("limits436")
const { ctx, url, check, shot, finish } = wallet
const account = await makeAccount(wallet, "Leftover")
const { own, tab } = account
const genesis = await client.genesisHash()
await openCustomNode(tab, url)
await tab.getByPlaceholder("wss://…").fill(EP as string)
await tab.getByPlaceholder("0x…").fill("")
await tab.getByRole("button", { name: "Save network" }).click()
await tab.getByRole("button", { name: "Confirm and save" }).waitFor({ timeout: 30_000 })
check("the node's genesis hash is shown", (await tab.getByText(genesis).count()) > 0, genesis)
await tab.getByRole("button", { name: "Confirm and save" }).click()
await tab.getByText("Network saved").waitFor()
await sendOrStop(check, "fund it", funder, transferSilt(own, parseAmount("1")))
const least = BigInt(String(await client.constant("Balances", "ExistentialDeposit")))

const page = await ctx.newPage()
await page.setViewportSize({ width: 400, height: 600 })
await page.goto(url(`popup.html#/send?from=${own}`))
await page.getByTestId("token-picker-row").first().waitFor({ timeout: 30_000 })
await page.getByTestId("picker-token-name").getByText("SILT", { exact: true }).first().click()
await page.getByPlaceholder("Enter address").fill(funder.ss58Address)
await page.waitForTimeout(1500)
await page.keyboard.press("Enter")
await page.getByRole("button", { name: "Max", exact: true }).click({ timeout: 30_000 })
const review = page.locator("[data-testid=component-review-button]:not([disabled])")
await review.waitFor({ timeout: 60_000 })
await shot(page, "1-form")
await review.click()
const stop = page.getByTestId("unknown-recipient")
await stop.waitFor({ timeout: 8_000 }).catch(() => {})
if (await stop.isVisible()) {
  await stop.getByText(/I've checked this address/).click()
  await stop.getByRole("button", { name: "Continue" }).click()
  await stop.waitFor({ state: "hidden" })
}
const confirm = page.locator("[data-testid=confirm-and-sign]:not([disabled])")
await confirm.waitFor({ timeout: 60_000 })
await shot(page, "2-review")
console.log(`     ${(await page.getByTestId("review-details").innerText()).replace(/\n+/g, " | ")}`)
const before = await siltBalance(client, own)
await confirm.click()
await page
  .locator("[data-testid=tx-progress][data-status=success]")
  .waitFor({ timeout: 120_000 })
  .catch(() => {})
await shot(page, "3-result")
const after = await siltBalance(client, own)
check(
  "Send Max: the wallet says Success",
  (await page.locator("[data-status=success]").count()) > 0
)
check("…one transaction", after.nonce === before.nonce + 1)
check(
  "…the account stays, above the minimum balance",
  after.free >= least && after.free < 1_000_000n,
  `${after.free} grains left, the minimum is ${least}`
)
await giveBack(check, account)
failed += await finish()
process.exit(failed ? 1 : 0)
