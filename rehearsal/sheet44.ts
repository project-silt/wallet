// 4.4: the pictures for Lee before the release build, in each theme. First on mainnet while it is
// not there yet ("Connecting to Silt…"), then on the testnet for the screens that need a chain.
// A throwaway account (phrase kept in KEEP) plus a watched public address; signs and sends nothing.
//
//   CHROMIUM=… EXT=<build>/chrome-mv3 KEEP=private-dir SHOTS=dir node sheet44.ts
import { writeFileSync } from "node:fs"
import { generateMnemonic } from "@scure/bip39"
import { wordlist } from "@scure/bip39/wordlists/english.js"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { openWallet, startImport } from "./wallet.ts"

const keep = process.env.KEEP
if (!keep) throw new Error("Set KEEP to a private folder for the throwaway phrase")
const WATCHED = "5H2jfM6FRDHtmeg9k8mpztp66AFTwhuGrArKdQPEe2o3Vxy6"
const THEMES = ["Estuary", "Opal", "Lagoon"]
const POPUP = { width: 400, height: 600 }
const WIDE = { width: 1440, height: 900 }

const { ctx, url, shot, check, finish } = await openWallet("sheet44")
ctx.setDefaultTimeout(30_000)

const welcome = await ctx.newPage()
await welcome.setViewportSize({ width: 1280, height: 800 })
await welcome.goto(url("onboarding.html"))
await welcome.getByTestId("onboarding-watch-button").waitFor()
await shot(welcome, "estuary-01-welcome")
await startImport(welcome, url)

const words = generateMnemonic(wordlist, 256)
writeFileSync(`${keep}/throwaway-sheet44.phrase`, words, { mode: 0o600 })
const page = await ctx.newPage()
await page.setViewportSize(WIDE)
await page.goto(url("dashboard.html#/accounts/add/mnemonic"))
await page.getByPlaceholder("Choose a name").fill("My account")
await page.getByPlaceholder("Enter your 24 recovery words").fill(words)
await page.getByTestId("phrase-account").waitFor()
await page.getByTestId("account-add-mnemonic-import-button").click()
await page.waitForTimeout(3000)
await page.goto(url("dashboard.html#/accounts/add/watched"))
await page.getByPlaceholder("Choose a name").fill("Watched")
await page.getByPlaceholder("Enter a Silt address").fill(WATCHED)
await page.getByRole("button", { name: "Add", exact: true }).click()
await page.getByText("Account added").first().waitFor()
check("wallet ready", true)

const setTheme = async (name: string) => {
  await page.setViewportSize(WIDE)
  await page.goto(url("dashboard.html#/settings/appearance"))
  await page.getByRole("button", { name, exact: true }).click()
  await page.waitForTimeout(800)
}
const visit = async (
  p: Page,
  path: string,
  size: { width: number; height: number },
  wait = 4000
) => {
  await p.setViewportSize(size)
  await p.goto(url(path))
  // a new address in the same page keeps any open window: start from a fresh page
  await p.reload()
  await p.waitForTimeout(wait)
}
const popup = await ctx.newPage()
const tag = (theme: string, n: string) => `${theme.toLowerCase()}-${n}`
const safe = async (what: string, fn: () => Promise<void>) => {
  try {
    await fn()
  } catch (e) {
    check(what, false, String(e).split("\n")[0])
  }
}

const mainnetScreens = async (theme: string) => {
  await safe("network page", async () => {
    await visit(page, "dashboard.html#/settings/network", WIDE)
    await shot(page, tag(theme, "02-network-mainnet"))
  })
  await safe("portfolio connecting", async () => {
    await visit(page, "dashboard.html#/portfolio", WIDE)
    await page.getByText("My account", { exact: true }).first().click()
    await page.waitForTimeout(2500)
    await shot(page, tag(theme, "03-portfolio-connecting"))
  })
  await safe("popup connecting", async () => {
    await visit(popup, "popup.html#/portfolio", POPUP)
    await shot(popup, tag(theme, "04-popup-connecting"))
  })
  await safe("mining account", async () => {
    await visit(page, "dashboard.html#/accounts/add/mined", WIDE, 2500)
    await page.mouse.move(0, 0) // no hover left over from the theme buttons
    await shot(page, tag(theme, "05-mining-key-file-line"))
    await page.getByTestId("key-file-link").click()
    await page.getByTestId("key-file-note").waitFor()
    await page.waitForTimeout(1500) // the page fades in
    await shot(page, tag(theme, "06-backup-file-note"))
  })
  await safe("developer mode toggle", async () => {
    await visit(page, "dashboard.html#/settings/general", WIDE, 2500)
    await shot(page, tag(theme, "07-settings-developer-mode"))
  })
}

const testnetScreens = async (theme: string) => {
  await safe("popup testnet", async () => {
    await visit(popup, "popup.html#/portfolio", POPUP, 8000)
    await shot(popup, tag(theme, "10-popup-testnet"))
  })
  await safe("receive", async () => {
    await popup
      .getByRole("button", { name: /^receive$/i })
      .first()
      .click()
    await popup.locator("#copy-address-modal").waitFor()
    await popup.waitForTimeout(1500)
    await shot(popup, tag(theme, "11-receive-list"))
    await popup.getByTestId("receive-account-row").first().click()
    await popup.waitForTimeout(2500)
    await shot(popup, tag(theme, "12-receive-qr"))
  })
  await safe("swap", async () => {
    await visit(popup, "popup.html#/portfolio", POPUP, 5000)
    await popup
      .getByRole("button", { name: /^swap$/i })
      .first()
      .click()
    await popup.waitForTimeout(4000)
    await shot(popup, tag(theme, "13-swap-from-silt"))
  })
  await safe("markets", async () => {
    await visit(page, "dashboard.html#/portfolio", WIDE, 6000)
    await shot(page, tag(theme, "14-dashboard-markets-button"))
    // Markets opens the subnets list (in its own tab from the full screen): open that list here
    await visit(page, "dashboard.html#/bittensor/subnets", WIDE, 8000)
    await shot(page, tag(theme, "15-markets-list"))
  })
  await safe("subnet page", async () => {
    await visit(page, "dashboard.html#/bittensor/subnets/8", WIDE, 10_000)
    await shot(page, tag(theme, "16-subnet-page"))
    await page.mouse.wheel(0, 700)
    await page.waitForTimeout(1000)
    await shot(page, tag(theme, "17-subnet-validators"))
  })
  await safe("activity", async () => {
    await visit(page, "dashboard.html#/tx-history", WIDE, 10_000)
    await shot(page, tag(theme, "18-activity"))
  })
  await safe("subnet tools", async () => {
    await visit(page, "dashboard.html#/settings/subnet-tools", WIDE, 8000)
    await shot(page, tag(theme, "19-subnet-tools"))
  })
}

for (const theme of THEMES) {
  await setTheme(theme)
  await shot(page, tag(theme, "00-appearance"))
  await page.evaluate(async () => {
    const chrome = (globalThis as any).chrome
    await chrome.storage.local.remove("siltNetwork")
    const { settings = {} } = await chrome.storage.local.get("settings")
    await chrome.storage.local.set({ settings: { ...settings, subnetDeveloperMode: false } })
  })
  await mainnetScreens(theme)
}

// the testnet, chosen in Settings → Network, and developer mode on
await visit(page, "dashboard.html#/settings/network", WIDE, 2000)
await page.getByTestId("network-select").locator("button").first().click()
await page.getByRole("option", { name: "Silt testnet", exact: true }).click()
await page.getByTestId("network-status").getByText("Connected").waitFor()
check("testnet connected", true)
await page.evaluate(async () => {
  const chrome = (globalThis as any).chrome
  const { settings = {} } = await chrome.storage.local.get("settings")
  await chrome.storage.local.set({ settings: { ...settings, subnetDeveloperMode: true } })
})
for (const theme of THEMES) {
  await setTheme(theme)
  await testnetScreens(theme)
}

process.exit(await finish())
