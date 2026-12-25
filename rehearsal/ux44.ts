// 4.4, Lee's UX fixes before the release build:
// - Send and Swap while "Connecting to Silt…": no balance shown as current, no way to a review
//   (UX 14, W7 d)
// - Swap names the account on both sides, from the wallet's own accounts (UX 2, W7 c)
// - Subnet tools lists accounts by name and silt_ form (UX 4)
// A throwaway account (phrase kept in KEEP, never funded) and the testnet for the second part.
// Signs and sends nothing.
//
//   CHROMIUM=… EXT=<build>/chrome-mv3 KEEP=private-dir SHOTS=dir node ux44.ts
import { rmSync, writeFileSync } from "node:fs"
import { generateMnemonic } from "@scure/bip39"
import { wordlist } from "@scure/bip39/wordlists/english.js"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { chooseTestnet, openWallet, startImport } from "./wallet.ts"

const keep = process.env.KEEP
if (!keep) throw new Error("Set KEEP to a private folder for the throwaway phrase")
const POPUP = { width: 400, height: 600 }
const WIDE = { width: 1440, height: 900 }
/** a figure shown as an amount: 0.00, 1,234.56, 0.004 */
const FIGURE = /\b\d{1,3}(,\d{3})*\.\d+\b/

// since launch mainnet connects at once; "still connecting" (14) needs it out of reach
const { ctx, url, shot, check, finish } = await openWallet("ux44", undefined, undefined, {
  mainnetUnreachable: true,
})
ctx.setDefaultTimeout(30_000)
const text = (page: Page) => page.locator("body").innerText()

const welcome = await ctx.newPage()
await welcome.setViewportSize({ width: 1280, height: 800 })
await startImport(welcome, url)
const words = generateMnemonic(wordlist, 256)
const phrase = `${keep}/throwaway-ux44.phrase`
writeFileSync(phrase, words, { mode: 0o600 })
const page = await ctx.newPage()
await page.setViewportSize(WIDE)
await page.goto(url("dashboard.html#/accounts/add/mnemonic"))
await page.getByPlaceholder("Choose a name").fill("My account")
await page.getByPlaceholder("Enter your 24 recovery words").fill(words)
await page.getByTestId("phrase-account").waitFor()
await page.getByTestId("account-add-mnemonic-import-button").click()
await page.waitForTimeout(3000)
check("wallet ready, on mainnet", true)

const popup = await ctx.newPage()
await popup.setViewportSize(POPUP)
const home = async () => {
  await popup.goto(url("popup.html#/portfolio"))
  await popup.reload()
  await popup.waitForTimeout(4000)
}

// ---- 14: mainnet, still connecting ----
await home()
check(
  "popup: no balance figure while connecting",
  !FIGURE.test(await text(popup)),
  (await text(popup)).match(FIGURE)?.[0]
)
const sendButton = popup.getByRole("button", { name: /^send$/i }).first()
console.log(
  `     the Send button while connecting: ${(await sendButton.isDisabled()) ? "disabled" : "enabled"}`
)
// the Send page itself, as the button would open it
const send = await ctx.newPage()
await send.setViewportSize(POPUP)
await send.goto(url("popup.html#/send"))
await send.waitForTimeout(6000)
await shot(send, "14-send-connecting")
const sendText = await text(send)
console.log(`     Send while connecting: ${sendText.replace(/\n+/g, " / ").slice(0, 500)}`)
const sendReview = send.getByRole("button", { name: /^(review|continue|send)$/i })
const sendCanGoOn =
  (await sendReview.count()) > 0 &&
  (await sendReview.evaluateAll((els) => els.some((e) => !(e as HTMLButtonElement).disabled)))
check("Send while connecting: no way to a review", !sendCanGoOn)
check("Send while connecting: says Connecting to Silt…", sendText.includes("Connecting to Silt"))
check(
  "Send while connecting: no balance figure presented",
  !FIGURE.test(sendText),
  sendText.match(FIGURE)?.[0]
)
await send.close()

await home()
await popup
  .getByRole("button", { name: /^swap$/i })
  .first()
  .click()
await popup.waitForTimeout(6000)
await shot(popup, "14-swap-connecting")
const swapText = await text(popup)
console.log(`     Swap while connecting: ${swapText.replace(/\n+/g, " / ").slice(0, 500)}`)
const swapReview = popup.getByRole("button", { name: "Review", exact: true })
check("Swap while connecting: says Connecting to Silt…", swapText.includes("Connecting to Silt"))
check(
  "Swap while connecting: Review is disabled",
  (await swapReview.count()) === 0 || (await swapReview.isDisabled())
)
check(
  "Swap while connecting: no balance figure presented",
  !FIGURE.test(swapText),
  swapText.match(FIGURE)?.[0]
)

// ---- testnet ----
await chooseTestnet(page, url)

// 2: Swap names the account on both sides
await home()
await popup
  .getByRole("button", { name: /^swap$/i })
  .first()
  .click()
await popup.getByTestId("swap-account-chip").nth(1).waitFor()
await popup.waitForTimeout(5000)
const chips = (await popup.getByTestId("swap-account-chip").allInnerTexts()).map((t) => t.trim())
check(
  "Swap: both sides name the account",
  chips.length === 2 && chips.every((c) => c === "My account"),
  chips.join(" | ")
)
await shot(popup, "02-swap-both-named")

// 4: Subnet tools: name and silt_ form
await page.goto(url("dashboard.html#/settings/general"))
await page.getByLabel("Subnet developer mode").locator("xpath=..").click()
await page.waitForTimeout(1000)
await page.goto(url("dashboard.html#/settings/subnet-tools"))
await page.reload()
await page.getByTestId("subnet-tools-hotkeys").waitFor()
await page.waitForTimeout(6000)
const option = (
  await page.getByTestId("subnet-tools-hotkeys").locator("option").first().innerText()
).trim()
check(
  "Subnet tools: the account with its short 5… address (Lee, Dec 17: never silt_)",
  /^My account \(5\S{4}…\S{5}\)$/.test(option),
  option
)
await shot(page, "04-subnet-tools-address")

rmSync(phrase)
process.exit(await finish())
