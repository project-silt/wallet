// A Silt v1 account that the genesis carried over signs in 4.2: one SILT transfer, in a block and
// successful (W7's evidence for AC-1). Uses the public v1 test account (seed 0x01..0x20), which
// every Silt v2 dev chain carries over, and goes to it as a user would: words, custom node, Send.
//
//   CODE_SHA256=… SPEC=… EP=ws://127.0.0.1:29981 CHROMIUM=… SHOTS=<folder> node v1-send42.ts

import { createHash } from "node:crypto"
import { entropyToMnemonic } from "../apps/extension/node_modules/@scure/bip39/index.js"
import { wordlist } from "../apps/extension/node_modules/@scure/bip39/wordlists/english.js"
import { legacyAddress } from "../apps/extension/src/core/silt/legacy.ts"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { client, funder } from "./devtx.ts"
import { legacySigning, siltBalance } from "./lib/reads.ts"
import { formatAmount } from "./lib/units.ts"
import { openCustomNode, openWallet, startImport } from "./wallet.ts"

const seed = Uint8Array.from({ length: 32 }, (_, i) => i + 1)
const own = legacyAddress(seed)
const to: string = funder.ss58Address
const genesis = await client.genesisHash()

const code = (await client.call("state_getStorage", ["0x3a636f6465", genesis])) as string
const sha = createHash("sha256")
  .update(Buffer.from(code.slice(2), "hex"))
  .digest("hex")
const spec = ((await client.call("state_getRuntimeVersion", [])) as { specVersion: number })
  .specVersion
if (sha !== process.env.CODE_SHA256 || String(spec) !== process.env.SPEC)
  throw new Error(`not the runtime asked for (CODE_SHA256, SPEC): ${sha}, spec ${spec}`)
console.log(`     genesis code ${sha}, spec ${spec}`)

const { ctx, tab: first, url, check, shot, finish } = await openWallet("v1-send42")
const before = await siltBalance(client, own)
const toBefore = await siltBalance(client, to)
check(
  "the chain's genesis carried the v1 account over",
  (await legacySigning(client, own)) === "ready"
)
console.log(`     ${own} holds ${formatAmount(before.free, 9)} SILT, nonce ${before.nonce}`)

await first.setViewportSize({ width: 1280, height: 800 })
await startImport(first, url)

const tab: Page = await ctx.newPage()
await tab.setViewportSize({ width: 1440, height: 1000 })

// ---- the dev chain as a custom node: its hash is shown and confirmed (SD-6) ----
await openCustomNode(tab, url)
await tab.getByPlaceholder("wss://…").waitFor()
await shot(tab, "send-00-network")
await tab.getByPlaceholder("wss://…").fill(process.env.EP ?? "ws://127.0.0.1:39944")
await tab.getByPlaceholder("0x…").fill("")
await tab.getByRole("button", { name: "Save network" }).click()
await tab.getByRole("button", { name: "Confirm and save" }).waitFor({ timeout: 30_000 })
check("the node's genesis hash is shown", (await tab.getByText(genesis).count()) > 0)
await shot(tab, "send-01-confirm-chain")
await tab.getByRole("button", { name: "Confirm and save" }).click()
await tab.getByText("Network saved").waitFor()

// ---- the v1 words ----
await tab.goto(url("dashboard.html#/accounts/add/mined"))
await tab.getByPlaceholder("Choose a name").fill("My v1 account")
await tab.getByPlaceholder("Enter your 24 recovery words").fill(entropyToMnemonic(seed, wordlist))
const found = tab.getByTestId("phrase-account")
await found.getByText(/ SILT on /).waitFor({ timeout: 60_000 })
check("the mining account is found", true, await found.innerText())
await shot(tab, "send-02-import")
await tab.getByTestId("account-add-mnemonic-import-button").click()
await tab.getByText("Account imported").waitFor({ timeout: 30_000 })
await tab.waitForTimeout(6000)
await shot(tab, "send-03-portfolio")

// ---- send ----
const page: Page = await ctx.newPage()
await page.setViewportSize({ width: 400, height: 600 })
await page.goto(url(`popup.html#/send?from=${own}`))
await page.waitForTimeout(3000)
await shot(page, "send-04-token")
await page.getByTestId("token-picker-row").first().waitFor({ timeout: 30_000 })
await page.getByTestId("picker-token-name").getByText("SILT", { exact: true }).first().click()
await page.getByPlaceholder("Enter address").fill(to)
await page.waitForTimeout(1500)
await page.keyboard.press("Enter")
await page.locator("input").first().fill("1.5", { timeout: 30_000 })
const review = page.locator("[data-testid=component-review-button]:not([disabled])")
await review.waitFor({ timeout: 60_000 })
await shot(page, "send-05-form")
await review.click()
// On a fresh chain nobody has used the recipient, so the wallet stops and asks.
const stop = page.getByTestId("unknown-recipient")
await stop.waitFor({ timeout: 20_000 }).catch(() => {})
if (await stop.isVisible()) {
  await shot(page, "send-06-stop")
  await stop.getByText(/I've checked this address/).click()
  await stop.getByRole("button", { name: "Continue" }).click()
  await stop.waitFor({ state: "hidden" })
  await page.waitForTimeout(800)
}
await page.locator("[data-testid=confirm-and-sign]:not([disabled])").waitFor({ timeout: 60_000 })
await shot(page, "send-07-review")
console.log(`     ${(await page.getByTestId("review-details").innerText()).replace(/\n+/g, " | ")}`)
await page.getByTestId("confirm-and-sign").click()
await page
  .locator("[data-testid=tx-progress][data-status=success]")
  .waitFor({ timeout: 240_000 })
  .catch(async (e) => {
    await shot(page, "send-08-stuck")
    console.log((await page.locator("body").innerText()).replace(/\n+/g, " | "))
    console.log(
      `nonce ${(await siltBalance(client, own)).nonce}, head ${(await client.call("chain_getHeader", [])).number}`
    )
    throw e
  })
await shot(page, "send-08-done")
check("the wallet says Success", true)

// ---- what the chain says ----
const after = await siltBalance(client, own)
const sent = (await siltBalance(client, to)).free - toBefore.free
check("the nonce went up by one", after.nonce === before.nonce + 1)
check("1.5 SILT arrived", sent === 1_500_000_000n, formatAmount(sent, 9))
const fee = before.free - after.free - 1_500_000_000n
check("the sender paid that and the fee", fee > 0n, `fee ${formatAmount(fee, 9)}`)
const entry = await page.evaluate(async () => {
  const { siltActivity } = await (globalThis as any).chrome.storage.local.get("siltActivity")
  return Object.values(siltActivity ?? {}).flat()[0] as {
    hash: string
    blockNumber?: number
    status: string
  }
})
console.log(`     tx ${entry.hash} in block ${entry.blockNumber}: ${entry.status}`)
process.exit((await finish()) ? 1 : 0)
