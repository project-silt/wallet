// 4.0.3: a new wallet connects to the testnet with no setup, and a node it can't reach (or an
// unset node) shows "Not connected" with the reason instead of spinners or "SNundefined".
//
//   node scripts/build-silt.mjs && cd rehearsal
//   CHROMIUM=… node network.ts
import { mkdirSync, rmSync } from "node:fs"
import { type BrowserContext, chromium, type Page } from "../node_modules/playwright-core/index.mjs"

const EXT =
  process.env.EXT ?? new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname
const OUT = process.env.OUT ?? new URL("./screenshots-network", import.meta.url).pathname
const PROFILE = new URL("./.chrome-profile-network", import.meta.url).pathname
const PASSWORD = "test-wallet-password"
const DEAD = "ws://127.0.0.1:1"
rmSync(PROFILE, { recursive: true, force: true })
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

let n = 0
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-${name}.png` })
}
const results: [string, boolean][] = []
const check = (name: string, ok: boolean, detail: unknown = "") => {
  results.push([name, ok])
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`)
}
const visible = (page: Page, testId: string, timeout = 30_000) =>
  page
    .getByTestId(testId)
    .first()
    .waitFor({ timeout })
    .then(
      () => true,
      () => false
    )

const ctx: BrowserContext = await chromium.launchPersistentContext(PROFILE, {
  executablePath: process.env.CHROMIUM,
  headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  viewport: { width: 1180, height: 860 },
})
let [sw] = ctx.serviceWorkers()
sw ??= await ctx.waitForEvent("serviceworker")
const id = new URL(sw.url()).host
const url = (p: string) => `chrome-extension://${id}/${p}`
const errors: string[] = []
ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`)))

// ---- a fresh wallet, network never touched ----
const tab = await ctx.newPage()
for (const p of ctx.pages()) if (p !== tab) await p.close()
tab.on("pageerror", (e) => errors.push(e.message))
await tab.goto(url("onboarding.html"))
await tab.getByRole("button", { name: "Create a new account" }).click()
await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
await tab.getByLabel("Confirm password").fill(PASSWORD)
await tab.getByRole("button", { name: "Continue" }).click()
await tab.getByRole("heading", { name: "Your recovery phrase" }).waitFor()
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
await tab.getByLabel("Name").fill("Network tester")
await tab.getByRole("button", { name: "Create account" }).click()
await tab.getByText("Your wallet is ready").first().waitFor({ timeout: 30_000 })

await tab.goto(url("dashboard.html#/"))
const ok = await visible(tab, "chain-status")
const status = ok ? await tab.getByTestId("chain-status").innerText() : ""
check(
  "a new wallet is on the testnet with no setup",
  ok && /Silt testnet \(v2\)/.test(status),
  status
)
await tab
  .getByText(/block #[\d,]+/)
  .first()
  .waitFor({ timeout: 30_000 })
check(
  "it reads blocks from the testnet",
  /block #/.test(await tab.getByTestId("chain-status").innerText())
)
await tab.getByTestId("silt-free").waitFor({ timeout: 30_000 })
check("the balance loads", true)
await shot(tab, "testnet-default")

await tab.goto(url("dashboard.html#/settings"))
const mainnet = tab.getByLabel("Chain").locator('option[value="mainnet"]')
check(
  "mainnet can't be chosen before launch",
  await mainnet.evaluate((o) => (o as HTMLOptionElement).disabled),
  await mainnet.innerText()
)
check(
  "Settings shows the testnet node",
  (await tab.getByLabel("Node address").inputValue()) === "wss://testnet-rpc.siltnetwork.org"
)
await tab
  .getByText(/spec \d+/)
  .first()
  .waitFor({ timeout: 30_000 })
await shot(tab, "settings-testnet")

// ---- a node that can't be reached ----
await tab.getByLabel("Node address").fill(DEAD)
check(
  "editing the node makes it a custom node",
  (await tab.getByLabel("Chain").inputValue()) === "custom"
)
await tab.getByLabel("Expected genesis hash (optional)").fill("")
await tab.getByRole("button", { name: "Save network" }).click()
await tab.getByText("Saved.").waitFor()

const started = Date.now()
await tab.goto(url("dashboard.html#/"))
const shown = await visible(tab, "not-connected", 30_000)
check(`Portfolio says not connected (after ${Math.round((Date.now() - started) / 1000)} s)`, shown)
const portfolioText = await tab.locator("body").innerText()
check("the balance isn't left spinning", (await tab.getByRole("status").count()) === 0)
check("no SNundefined on Portfolio", !portfolioText.includes("undefined"), portfolioText)
await shot(tab, "portfolio-not-connected")

for (const [route, title] of [
  ["trade", "Trade"],
  ["stake", "Stake"],
  ["send", "Send"],
] as const) {
  await tab.goto(url(`dashboard.html#/${route}`))
  const gated = await visible(tab, "not-connected", 30_000)
  const text = await tab.locator("body").innerText()
  check(
    `${title} says not connected, with no spinner or undefined`,
    gated && (await tab.getByRole("status").count()) === 0 && !text.includes("undefined"),
    text
  )
  await shot(tab, `${route}-not-connected`)
}

// Try again and Network settings are there; Network settings opens Settings.
await tab.goto(url("dashboard.html#/trade"))
await visible(tab, "not-connected")
check("Try again is offered", await tab.getByRole("button", { name: "Try again" }).isVisible())
await tab.getByRole("button", { name: "Network settings" }).click()
await tab.getByLabel("Chain").waitFor()
check("Network settings opens Settings", tab.url().endsWith("#/settings"))

// ---- the empty mainnet preset saved by 4.0.2 resolves to the testnet ----
await tab.evaluate(() =>
  chrome.storage.local.set({
    siltNetwork: {
      id: "mainnet",
      name: "Silt mainnet (v2)",
      endpoint: "",
      genesis: null,
      history: "https://rpc.siltnetwork.org/history/v1",
      explorer: "https://siltapp.io",
    },
  })
)
await tab.goto(url("dashboard.html#/"))
const back = await visible(tab, "chain-status", 30_000)
check(
  "a wallet saved on the empty mainnet entry (4.0.2) is moved to the testnet",
  back && /Silt testnet/.test(await tab.getByTestId("chain-status").innerText())
)
await tab.getByTestId("silt-free").waitFor({ timeout: 30_000 })
await shot(tab, "upgraded-from-4.0.2")

check("no page errors", errors.length === 0, errors)
await ctx.close()
rmSync(PROFILE, { recursive: true, force: true })
const failed = results.filter(([, ok]) => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed. Screenshots in ${OUT}`)
process.exit(failed ? 1 : 0)
