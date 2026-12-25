// 4.4.2 (Lee, Dec 17, ADDRESS-RULE-DEC17.md): only 5… addresses, everywhere a person reads one.
// Receive shows the 5… address and its QR, with no "Other format" switch. The SILT staking
// picker names validators with their short 5… address underneath, never a silt_ form.
// Throwaway account, headless, read-only: nothing is sent or signed.
//
//   CHROMIUM=… EXT=dir KEEP=private-dir SHOTS=dir node addresses44.ts
import { writeFileSync } from "node:fs"
import { generateMnemonic } from "@scure/bip39"
import { wordlist } from "@scure/bip39/wordlists/english.js"
import { chooseTestnet, openWallet, startImport } from "./wallet.ts"

const keep = process.env.KEEP
if (!keep) throw new Error("Set KEEP to a private folder for the throwaway phrase")
const { ctx, url, shot, check, finish } = await openWallet("addresses44")
ctx.setDefaultTimeout(30_000)

const words = generateMnemonic(wordlist, 256)
writeFileSync(`${keep}/throwaway-addresses44.phrase`, words, { mode: 0o600 })
const first = await ctx.newPage()
await first.setViewportSize({ width: 1280, height: 800 })
await startImport(first, url)
// 4.4: mainnet by default, the testnet only when chosen
await chooseTestnet(first, url)
const add = await ctx.newPage()
await add.setViewportSize({ width: 1440, height: 900 })
await add.goto(url("dashboard.html#/accounts/add/mnemonic"))
await add.getByPlaceholder("Choose a name").fill("Addresses")
await add.getByPlaceholder("Enter your 24 recovery words").fill(words)
await add.getByTestId("phrase-account").waitFor()
await add.getByTestId("account-add-mnemonic-import-button").click()
await add.waitForTimeout(4000)

// ---- Receive ----
const popup = await ctx.newPage()
await popup.setViewportSize({ width: 400, height: 600 })
await popup.goto(url("popup.html?embedded#/portfolio"))
await popup
  .getByRole("button", { name: /^receive$/i })
  .first()
  .click()
const modal = popup.locator("#copy-address-modal")
await modal.waitFor()
await popup.waitForTimeout(1500)
const shownText = async () => (await modal.innerText()).replace(/\n+/g, " | ")
const list = await shownText()
check(
  "the account list shows its 5… address, no silt_",
  /\b5\w{4}…\w{5}/.test(list) && !/silt_/.test(list),
  list.slice(0, 120)
)
// the account's QR button: the one before its copy button
if (list.startsWith("Select account")) await modal.locator("button").nth(-2).click()
await popup.waitForTimeout(2500)
const before = await shownText()
await shot(popup, "receive")
check(
  "Receive shows the 5… address, no silt_",
  /\b5\w{4}…\w{5}/.test(before) && !/silt_/.test(before),
  before.slice(0, 220)
)
check('no "Also works" line', !before.includes("Also works"))
check("no Other format switch", (await modal.getByTestId("other-format").count()) === 0)
const qr = await modal
  .locator('img[src^="blob:"]')
  .first()
  .getAttribute("src")
  .catch(() => "")
check("a QR code", !!qr)

// ---- the SILT staking validator picker (read only) ----
const dash = await ctx.newPage()
await dash.setViewportSize({ width: 1280, height: 800 })
await dash.goto(url("dashboard.html#/portfolio/tokens/SILT"))
await dash.waitForTimeout(6000)
await shot(dash, "silt-token")
const stake = dash.getByRole("button", { name: /^stake$/i }).first()
if (await stake.count()) {
  await stake.click()
  await dash.waitForTimeout(6000)
  await shot(dash, "stake-form")
  await dash.getByText("Select validator").first().click()
  await dash.getByTestId("validator-row").first().waitFor()
  await dash.waitForTimeout(8000)
  await shot(dash, "stake-picker")
  const rows = await dash.getByTestId("validator-row").allInnerTexts()
  const addresses = await dash.getByTestId("validator-address").allInnerTexts()
  console.log(rows.map((r) => r.replace(/\n+/g, " | ")).join("\n"))
  check(
    "validators: their short 5… address, never a silt_ form",
    rows.length > 0 &&
      addresses.every((a) => a.startsWith("5")) &&
      !rows.some((r) => r.includes("silt_")),
    `${rows.length} rows, ${addresses.filter((a) => a.startsWith("5")).length} 5…`
  )
} else check("a Stake button on the SILT page", false)

process.exit((await finish()) ? 1 : 0)
