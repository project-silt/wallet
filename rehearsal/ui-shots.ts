// Before/after screenshots for 4.1 (the restored Talisman interface): the same screens, in the
// popup (400×600) and the full-screen dashboard (1280×800), on the public testnet. A fresh
// wallet plus a watch-only view of a funded testnet account; nothing is signed.
//
//   CHROMIUM=… [EXT=dist] [OUT=dir] [WATCH=5…] node ui-shots.ts
//   FUNDER_SEED=… FUND=2 EP=wss://… …: also fund the new account and show it instead of WATCH
import { mkdirSync, rmSync } from "node:fs"
import { chromium, type Page } from "../node_modules/playwright-core/index.mjs"

const EXT =
  process.env.EXT ?? new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname
const OUT = process.env.OUT ?? new URL("./screenshots-ui", import.meta.url).pathname
const PROFILE = new URL("./.chrome-profile-ui", import.meta.url).pathname
const WATCH = process.env.WATCH ?? "5D5gFtUPRQYqz9qqpNVkNZErwQ1yTVB8smKjZv6GZ2Sd31Lw"
const PASSWORD = "test-wallet-password"
rmSync(PROFILE, { recursive: true, force: true })
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

const ctx = await chromium.launchPersistentContext(PROFILE, {
  executablePath: process.env.CHROMIUM,
  headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
})
let [sw] = ctx.serviceWorkers()
sw ??= await ctx.waitForEvent("serviceworker")
const id = new URL(sw.url()).host
const url = (p: string) => `chrome-extension://${id}/${p}`

const shot = async (page: Page, name: string, wait = 2500) => {
  await page.waitForTimeout(wait)
  await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log("shot", name)
}

// ---- setup (4.0.x screens; 4.1 overrides through UI_SETUP=41) ----
const tab = await ctx.newPage()
await tab.setViewportSize({ width: 1280, height: 800 })
for (const p of ctx.pages()) if (p !== tab) await p.close()
await tab.goto(url("onboarding.html"))
await shot(tab, "onboarding-welcome", 1500)
await tab.getByRole("button", { name: "Create a new account" }).click()
await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
await tab.getByLabel("Confirm password").fill(PASSWORD)
await shot(tab, "onboarding-password", 500)
await tab.getByRole("button", { name: "Continue" }).click()
await tab.getByRole("heading", { name: "Your recovery phrase" }).waitFor()
await shot(tab, "onboarding-phrase", 500)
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
await tab.getByLabel("Name").fill("My account")
await tab.getByRole("button", { name: "Create account" }).click()
await tab.getByText("Your wallet is ready").first().waitFor({ timeout: 30_000 })
await shot(tab, "onboarding-done", 500)

await tab.goto(url("dashboard.html#/accounts/add"))
await tab.getByRole("tab", { name: "Watch" }).click()
await tab.getByLabel("Silt address").fill(WATCH)
await tab.getByLabel("Name").fill("Testnet account")
await tab.getByRole("button", { name: "Watch" }).last().click()
await tab.waitForTimeout(1000)
let shown = WATCH
if (process.env.FUND && process.env.FUNDER_SEED) {
  await tab.goto(url("dashboard.html#/receive"))
  const own = (await tab.getByTestId("address").innerText()).trim()
  const { devSend, funder, client } = await import("./devtx.ts")
  const { transferSilt } = await import("./lib/calls.ts")
  const r = await devSend(funder, transferSilt(own, BigInt(process.env.FUND) * 1_000_000_000n))
  console.log("funded", own, r.ok ? "ok" : r.error)
  client.close()
  shown = own
}
await tab.evaluate(async (address) => {
  const s = ((await chrome.storage.local.get("settings")).settings ?? {}) as object
  await chrome.storage.local.set({ settings: { ...s, selectedAccount: address } })
}, shown)

// ---- full screen ----
for (const [route, name] of [
  ["", "portfolio"],
  ["stake", "stake"],
  ["trade", "trade"],
  ["activity", "activity"],
  ["settings", "settings"],
] as const) {
  await tab.goto(url(`dashboard.html#/${route}`))
  await shot(tab, `dashboard-${name}`, 5000)
}

// ---- popup ----
const popup = await ctx.newPage()
await popup.setViewportSize({ width: 400, height: 600 })
for (const [route, name] of [
  ["", "portfolio"],
  ["send", "send"],
  ["receive", "receive"],
  ["stake", "stake"],
  ["trade", "trade"],
  ["activity", "activity"],
  ["settings", "settings"],
  ["accounts", "accounts"],
] as const) {
  await popup.goto(url(`popup.html?embedded#/${route}`))
  await shot(popup, `popup-${name}`, 5000)
}

await ctx.close()
rmSync(PROFILE, { recursive: true, force: true })
console.log(`Screenshots in ${OUT}`)
