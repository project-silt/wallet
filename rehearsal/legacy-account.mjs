// Migration rehearsal check: restore a Silt Wallet 3.x phrase in Silt Wallet v2, check the
// address and balance on a migrated v2 node, then send. Build first (node scripts/build-silt.mjs).
// CHROME=<Chrome for Testing> node rehearsal/legacy-account.mjs "<24 words>" <address> ws://node <genesis> <dest> <amount> <out dir>
import { mkdirSync, rmSync, writeFileSync } from "node:fs"

const { chromium } = await import("playwright-core")
const [words, expectAddr, node, genesis, dest, amount, out] = process.argv.slice(2)
const EXT = new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname
const PROFILE = `${out}/profile`
rmSync(PROFILE, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const ctx = await chromium.launchPersistentContext(PROFILE, {
  executablePath: process.env.CHROME,
  headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  viewport: { width: 1180, height: 860 },
})
let [sw] = ctx.serviceWorkers()
sw ??= await ctx.waitForEvent("serviceworker")
const id = new URL(sw.url()).host
const url = (p) => `chrome-extension://${id}/${p}`
const errors = []
ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)))
const tab = await ctx.newPage()
tab.on("pageerror", (e) => errors.push(e.message))
for (const p of ctx.pages()) if (p !== tab) await p.close()
let n = 0
const shot = async (name) => {
  await tab.waitForTimeout(700)
  await tab.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-${name}.png` })
}
const settle = (t, timeout = 30000) => tab.getByText(t).first().waitFor({ timeout })
const result = { steps: {} }
try {
  await tab.goto(url("onboarding.html"))
  await settle("I already have a Silt account")
  await tab.getByRole("button", { name: "I already have a Silt account" }).click()
  await tab.getByLabel("Password", { exact: true }).fill("v2-wallet-lab-password")
  await tab.getByLabel("Confirm password").fill("v2-wallet-lab-password")
  await tab.getByRole("button", { name: "Continue" }).click()
  await tab.getByRole("tab", { name: "Legacy phrase" }).click()
  await tab.getByLabel("Recovery phrase").fill(words)
  await tab.getByLabel("Name").fill("Migrated Wallet 3.7.9")
  await tab.getByRole("button", { name: "Check" }).click()
  await settle("Address:")
  const shown = (await tab.locator("body").innerText()).match(/5[1-9A-HJ-NP-Za-km-z]{47}/)?.[0]
  result.steps.importAddress = shown
  result.steps.importAddressMatches = shown === expectAddr
  await shot("import-legacy-phrase")
  await tab.getByRole("button", { name: "Import this account" }).click()
  await tab.waitForTimeout(2500)
  await tab.goto(url("dashboard.html#/settings"))
  await settle("Network")
  await tab.getByLabel("Chain").selectOption("local")
  await tab.getByLabel("Node address").fill(node)
  await tab.getByLabel("Expected genesis hash (optional)").fill(genesis)
  await tab.getByRole("button", { name: "Save network" }).click()
  await settle(/spec \d+/)
  await shot("settings-v2-node")
  await tab.goto(url("dashboard.html#/"))
  await tab.waitForTimeout(6000)
  const portfolio = await tab.locator("body").innerText()
  result.steps.portfolioBefore = portfolio.slice(0, 700)
  await shot("portfolio-before")
  await tab.goto(url("dashboard.html#/send"))
  await tab.getByLabel("To").fill(dest)
  await tab.getByLabel("Amount").fill(amount)
  await tab.getByRole("button", { name: "Review" }).click()
  await tab.waitForTimeout(3000)
  await shot("send-review")
  result.steps.review = (await tab.locator("body").innerText()).slice(0, 900)
  await tab.getByRole("button", { name: "Confirm and sign" }).click()
  await settle(/Done\. The transaction is in a block\.|The chain rejected it/, 120000)
  result.steps.outcome = (await tab.locator("body").innerText()).match(
    /(Done\. The transaction is in a block\.|The chain rejected it[^\n]*)[\s\S]{0,300}/
  )?.[0]
  await shot("send-done")
  await tab
    .getByRole("button", { name: "Close" })
    .click()
    .catch(() => {})
  await tab.goto(url("dashboard.html#/"))
  await tab.waitForTimeout(6000)
  result.steps.portfolioAfter = (await tab.locator("body").innerText()).slice(0, 700)
  await shot("portfolio-after")
} catch (e) {
  result.error = String(e).slice(0, 600)
  await shot("error")
  result.page = (
    await tab
      .locator("body")
      .innerText()
      .catch(() => "")
  ).slice(0, 1200)
}
result.pageErrors = errors
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2))
console.log(JSON.stringify(result, null, 2))
await ctx.close()
