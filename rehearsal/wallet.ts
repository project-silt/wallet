// Open the built extension in Chromium and make a throwaway wallet, for the rehearsals.
import { mkdirSync, rmSync } from "node:fs"
import { type BrowserContext, chromium, type Page } from "../node_modules/playwright-core/index.mjs"

export const PASSWORD = "test-wallet-password"
const EXT =
  process.env.EXT ?? new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname

/**
 * `confirmStep`: the second Confirm step (4.5.0), off unless a test asks for it.
 * `mainnetUnreachable`: the browser can't find the mainnet node. Since launch mainnet connects in a
 * second, so this is how a test sees the wallet still "Connecting to Silt…".
 */
export async function openWallet(
  name: string,
  shots = process.env.SHOTS,
  ext = EXT,
  { mainnetUnreachable = false, confirmStep = false } = {}
) {
  const profile = new URL(`./.chrome-profile-${name}`, import.meta.url).pathname
  rmSync(profile, { recursive: true, force: true })
  if (shots) mkdirSync(shots, { recursive: true })
  const ctx: BrowserContext = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROMIUM,
    headless: true,
    args: [
      `--disable-extensions-except=${ext}`,
      `--load-extension=${ext}`,
      ...(mainnetUnreachable ? ["--host-resolver-rules=MAP rpc.siltnetwork.org ~NOTFOUND"] : []),
    ],
  })
  let [sw] = ctx.serviceWorkers()
  sw ??= await ctx.waitForEvent("serviceworker")
  if (!confirmStep)
    await sw.evaluate(async () => {
      const { settings } = await chrome.storage.local.get("settings")
      await chrome.storage.local.set({ settings: { ...settings, confirmEveryTransaction: false } })
    })
  const url = (p: string) => `chrome-extension://${new URL(sw.url()).host}/${p}`
  const errors: string[] = []
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`)))
  const tab = await ctx.newPage()
  await tab.setViewportSize({ width: 400, height: 600 })
  for (const p of ctx.pages()) if (p !== tab) await p.close()
  const shot = async (page: Page, file: string) => {
    if (shots) await page.screenshot({ path: `${shots}/${file}.png` })
  }
  let failed = 0
  const check = (what: string, ok: boolean, detail = "") => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`)
    if (!ok) failed++
  }
  const finish = async () => {
    check("no page errors", errors.length === 0, errors.join("; "))
    await ctx.close()
    rmSync(profile, { recursive: true, force: true })
    return failed
  }
  return { ctx, tab, url, shot, check, finish }
}

/** Create a new account through the onboarding screens. */
export async function createAccount(
  tab: Page,
  url: (p: string) => string,
  account = "My account",
  shot: (page: Page, file: string) => Promise<void> = async () => {}
) {
  await tab.goto(url("onboarding.html"))
  await tab.getByRole("button", { name: "Create a new account" }).waitFor()
  await shot(tab, "onboarding-welcome")
  await tab.getByRole("button", { name: "Create a new account" }).click()
  await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await tab.getByLabel("Confirm password").fill(PASSWORD)
  await shot(tab, "onboarding-password")
  await tab.getByRole("button", { name: "Continue" }).click()
  await tab.getByRole("heading", { name: "Your recovery phrase" }).waitFor()
  await shot(tab, "onboarding-hidden")
  await tab.getByRole("button", { name: "Show the words" }).click()
  await tab.getByText("I understand that losing these words").click()
  await shot(tab, "onboarding-phrase")
  const words = (await tab.locator("[data-testid=phrase] li").allInnerTexts()).map((t) =>
    t.replace(/^\d+\.\s*/, "").trim()
  )
  await tab.getByRole("button", { name: "I wrote them down" }).click()
  for (const label of await tab
    .locator("label span")
    .filter({ hasText: /^Word \d+$/ })
    .allInnerTexts())
    await tab
      .getByLabel(label, { exact: true })
      .fill(words[Number(label.trim().replace(/^Word\s+/i, "")) - 1])
  await tab.getByRole("button", { name: "Continue" }).click()
  await tab.getByLabel("Name").fill(account)
  await tab.getByRole("button", { name: "Create account" }).click()
  await tab.getByText("Your wallet is ready").first().waitFor({ timeout: 30_000 })
  await shot(tab, "onboarding-done")
}

/** Welcome, password, first account: up to the page with its recovery words. */
export async function startNew(page: Page, url: (p: string) => string) {
  await page.goto(url("onboarding.html"))
  await page.getByTestId("onboarding-new-wallet-button").click()
  await setPassword(page)
  await page.getByTestId("onboarding-verify-button").waitFor()
  // the testnet is chosen after the words step (the settings can't open in the middle of it)
}

/** Welcome, password: up to the import screen, with nothing in the wallet yet. */
export async function startImport(page: Page, url: (p: string) => string) {
  await page.goto(url("onboarding.html"))
  await page.getByTestId("onboarding-import-wallet-button").click()
  await setPassword(page)
  await page.getByText("Recovery words", { exact: true }).last().waitFor()
  await testnetIfAsked(page, url)
}

/**
 * 4.4: a new wallet is on mainnet. A run made for the testnet (EP on the testnet, or TESTNET=1)
 * chooses it in Settings → Network in a page of its own, as a person would, right after the
 * password; the onboarding page stays where it was.
 */
async function testnetIfAsked(page: Page, url: (p: string) => string) {
  if (!/testnet/.test(process.env.EP ?? "") && process.env.TESTNET !== "1") return
  const settings = await page.context().newPage()
  await chooseTestnet(settings, url)
  await settings.close()
}

async function setPassword(page: Page) {
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await page.getByLabel("Repeat password").fill(PASSWORD)
  await page.getByTestId("onboarding-password-confirm-button").click()
}

/**
 * 4.4: "Register a subnet" is in Settings → Subnet tools, which only subnet developer mode shows.
 * Turns the mode on in the stored settings, as Settings → General does, and opens the form.
 */
export async function openRegisterSubnet(page: Page, url: (p: string) => string) {
  if (!page.url().startsWith("chrome-extension://"))
    await page.goto(url("dashboard.html#/settings/general"))
  await page.evaluate(async () => {
    const chrome = (globalThis as any).chrome
    const { settings = {} } = await chrome.storage.local.get("settings")
    await chrome.storage.local.set({ settings: { ...settings, subnetDeveloperMode: true } })
  })
  await page.goto(url("dashboard.html#/settings/subnet-tools"))
  await page
    .getByTestId("subnet-tools-register")
    .getByRole("button", { name: "Register a subnet" })
    .click()
  // 4.4.3: the owner hotkey starts empty and is never the paying account; make one, as a person
  // would with "Create a hotkey" (its words are not backed up: a throwaway wallet)
  await page.getByTestId("register-create-hotkey").click()
  await page.getByTestId("mnemonic-acknowledge-button").click()
  await page.getByTestId("mnemonic-reveal-hint").click()
  await page.getByTestId("mnemonic-skip-verification-button").click()
  await page.getByTestId("register-hotkey").filter({ hasText: "Subnet hotkey" }).waitFor()
}

/**
 * 4.4: a new wallet is on mainnet, and the testnet only when chosen. Chooses "Silt testnet" in
 * Settings → Network, as a person does, and waits until it is connected.
 */
export async function chooseTestnet(page: Page, url: (p: string) => string) {
  await page.goto(url("dashboard.html#/settings/network"))
  await page.getByTestId("network-select").locator("button").first().click()
  await page.getByRole("option", { name: "Silt testnet", exact: true }).click()
  await page.getByTestId("network-status").getByText("Connected").waitFor({ timeout: 60_000 })
}

/**
 * 4.4: built-in networks are read-only, so a node of one's own is "Custom node". Opens Settings →
 * Network with "Custom node" chosen and its form ready; nothing is saved until "Save network".
 */
export async function openCustomNode(page: Page, url: (p: string) => string) {
  await page.goto(url("dashboard.html#/settings/network"))
  await page.getByTestId("network-select").locator("button").first().click()
  await page.getByRole("option", { name: "Custom node", exact: true }).click()
  await page.getByTestId("node-form").getByPlaceholder("wss://…").waitFor()
}
