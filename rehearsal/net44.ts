// 4.4: mainnet first. A new wallet is on mainnet and says "Connecting to Silt…" until mainnet
// answers, with no dates and no launch wording; the testnet only when chosen; built-in nodes are
// read-only; a saved custom node survives choosing another network and back (the bug Lee saw);
// the faucet only on the testnet; "Just watch an address" on the welcome screen; and the
// command-line key-file line on "Add your mining account". Sends nothing.
//
//   CHROMIUM=… EXT=<build>/chrome-mv3 SHOTS=<dir> node net44.ts
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { openWallet, PASSWORD, startImport } from "./wallet.ts"

const TESTNET = "wss://testnet-rpc.siltnetwork.org"
const TESTNET_GENESIS = "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534"
/** a public testnet address, only watched */
const WATCHED = "5H2jfM6FRDHtmeg9k8mpztp66AFTwhuGrArKdQPEe2o3Vxy6"
const DATES =
  /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b|\b20\d\d\b|go(es)? live|before launch|launch day|until launch/i

const { ctx, tab, url, shot, check, finish } = await openWallet("net44")
const text = (page: Page) => page.locator("body").innerText()
const stored = (page: Page, key: string) =>
  page.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key)

// ---- welcome: the watch option ----
await tab.goto(url("onboarding.html"))
await tab.getByTestId("onboarding-new-wallet-button").waitFor()
check(
  "welcome: Just watch an address",
  await tab.getByTestId("onboarding-watch-button").isVisible()
)
check(
  "welcome: below Create and Import",
  ((await tab.getByTestId("onboarding-watch-button").boundingBox())?.y ?? 0) >
    ((await tab.getByTestId("onboarding-import-wallet-button").boundingBox())?.y ?? 1e9)
)
await shot(tab, "01-welcome")

// ---- a wallet with no choice made ----
await startImport(tab, url)
const dash = await ctx.newPage()
await dash.setViewportSize({ width: 1280, height: 860 })
await dash.goto(url("dashboard.html#/settings/network"))
await dash.getByTestId("network-select").waitFor()
check("no network saved", (await stored(dash, "siltNetwork")) === undefined)
const sel = await dash.getByTestId("network-select").innerText()
check("default is Silt mainnet", sel.includes("Silt mainnet"), sel)
check("built-in node fields read-only", await dash.getByTestId("node-readonly").isVisible())
const ro = dash.getByTestId("node-readonly").locator("input")
check(
  "every built-in field disabled",
  (await ro.count()) === 3 &&
    (await ro.evaluateAll((els) => els.every((e) => (e as HTMLInputElement).disabled))),
  String(await ro.count())
)
check(
  "endpoint is mainnet's",
  (await ro.first().inputValue()) === "wss://rpc.siltnetwork.org",
  await ro.first().inputValue()
)
await dash.getByTestId("network-status").getByText("Connecting to Silt…").waitFor()
check("status: Connecting to Silt…", true)
check(
  "network page: no dates or launch wording",
  !DATES.test(await text(dash)),
  (await text(dash)).match(DATES)?.[0]
)
await shot(dash, "02-network-mainnet")

// ---- custom node: saved, then another network, then back ----
const pick = async (label: string) => {
  await dash.getByTestId("network-select").locator("button").first().click()
  await dash.getByRole("option", { name: label, exact: true }).click()
}
await dash.goto(url("dashboard.html#/settings/network"))
await dash.getByTestId("network-select").waitFor()
await pick("Custom node")
await dash.getByTestId("node-form").waitFor()
check(
  "custom: form editable",
  await dash.getByTestId("node-form").locator("input").first().isEditable()
)
check("custom: nothing changed yet", (await stored(dash, "siltNetwork")) === undefined)
const form = dash.getByTestId("node-form").locator("input")
await form.nth(0).fill(TESTNET)
await form.nth(1).fill(TESTNET_GENESIS)
await dash.getByRole("button", { name: "Save network" }).click()
await dash.getByText("Network saved").first().waitFor({ timeout: 30_000 })
const saved = (await stored(dash, "siltNetwork")) as { id: string; endpoint: string } | undefined
check(
  "custom saved and in use",
  saved?.id === "custom" && saved.endpoint === TESTNET,
  JSON.stringify(saved)
)
await dash.getByTestId("network-status").getByText("Connected").waitFor({ timeout: 30_000 })
check("custom: connected", true)
await shot(dash, "05-custom-saved")

await pick("Silt mainnet")
await dash.getByTestId("node-readonly").waitFor()
check("back on mainnet", ((await stored(dash, "siltNetwork")) as { id: string })?.id === "mainnet")
await pick("Custom node")
await dash.getByTestId("node-form").waitFor()
const back = (await stored(dash, "siltNetwork")) as { id: string; endpoint: string } | undefined
check(
  "custom node used again as saved",
  back?.id === "custom" && back.endpoint === TESTNET,
  JSON.stringify(back)
)
check(
  "custom form shows the saved node",
  (await dash.getByTestId("node-form").locator("input").first().inputValue()) === TESTNET
)
await dash.reload()
await dash.getByTestId("node-form").waitFor()
check(
  "custom node still there after reload",
  (await dash.getByTestId("node-form").locator("input").first().inputValue()) === TESTNET
)
await shot(dash, "06-custom-back")

// ---- the testnet, chosen ----
await pick("Silt testnet")
await dash.getByTestId("node-readonly").waitFor()
check(
  "testnet: read-only",
  (await dash.getByTestId("node-readonly").locator("input").first().inputValue()) === TESTNET
)
await dash.getByTestId("network-status").getByText("Connected").waitFor({ timeout: 30_000 })
await shot(dash, "07-testnet")

// ---- Add your mining account: the key-file line ----
await dash.goto(url("dashboard.html#/accounts/add/mined"))
const keyLink = dash.getByTestId("key-file-link")
await keyLink.waitFor()
check(
  "mining: key-file line",
  (await keyLink.innerText()) === "Mined with the command line? Use your key file.",
  await keyLink.innerText()
)
await shot(dash, "08-mining")
await keyLink.click()
await dash.getByTestId("key-file-note").waitFor()
const note = await dash.getByTestId("key-file-note").innerText()
check(
  "backup page: short note",
  note.startsWith("A command-line key file is made into a backup file first"),
  note
)
// no outside link until the siltcli command and this wallet are both out (Lee, Dec 15)
check(
  "backup page: no outside link",
  (await dash.getByTestId("key-file-note").locator("a").count()) === 0
)
await shot(dash, "09-backup-note")

const failedFirst = await finish()

// ---- watch only, from a fresh wallet ----
// since launch mainnet connects at once; the still-connecting portfolio needs it out of reach
const w = await openWallet("net44-watch", undefined, undefined, { mainnetUnreachable: true })
await w.tab.goto(w.url("onboarding.html"))
await w.tab.getByTestId("onboarding-watch-button").click()
await w.tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
await w.tab.getByLabel("Repeat password").fill(PASSWORD)
await w.tab.getByTestId("onboarding-password-confirm-button").click()
await w.tab.waitForURL(/dashboard\.html#\/accounts\/add\/watched/, { timeout: 30_000 })
w.check("watch: opens the watched-address form", true)
await w.shot(w.tab, "10-watch-form")
await w.tab.getByPlaceholder("Choose a name").fill("Watched")
await w.tab.getByPlaceholder("Enter a Silt address").fill(WATCHED)
await w.tab.getByRole("button", { name: "Add", exact: true }).click()
await w.tab.getByText("Account added").first().waitFor({ timeout: 30_000 })
w.check("watch: address added", true)
const wd = w.tab
await wd.setViewportSize({ width: 1280, height: 860 })
await wd.goto(w.url("dashboard.html#/portfolio"))
// a wallet that only watches opens on what it watches, not on "Get started" (Lee, 4.4)
await wd.getByText("Watched", { exact: true }).first().waitFor({ timeout: 20_000 })
await wd.waitForTimeout(2000)
w.check(
  "portfolio: opens on the watched account, not Get started",
  (await wd.getByTestId("section-get-started").count()) === 0
)
const conn = wd.getByTestId("connection-message")
const sawConnecting = await conn
  .getByText("Connecting to Silt…")
  .waitFor({ timeout: 20_000 })
  .then(
    () => true,
    () => false
  )
if (!sawConnecting) await w.shot(wd, "03x-portfolio-not-connecting")
w.check(
  "portfolio: Connecting to Silt…",
  sawConnecting,
  sawConnecting ? "" : (await text(wd)).slice(0, 600)
)
w.check("portfolio: no testnet line", !(await text(wd)).includes("testnet"))
w.check(
  "portfolio: no dates or launch wording",
  !DATES.test(await text(wd)),
  (await text(wd)).match(DATES)?.[0]
)
w.check(
  "portfolio: no Fund your account on mainnet",
  !(await text(wd)).includes("Fund your account")
)
// a while later it is still the same plain state, never an error
await wd.waitForTimeout(15_000)
w.check(
  "still Connecting, no error text",
  (await conn.innerText()).trim() === "Connecting to Silt…",
  await conn.innerText()
)
await w.shot(wd, "03-portfolio-connecting")

const popup = await w.ctx.newPage()
await popup.setViewportSize({ width: 400, height: 600 })
await popup.goto(w.url("popup.html"))
// the popup lists the watched account
await popup.getByText("Watched", { exact: true }).first().waitFor({ timeout: 20_000 })
w.check("popup: shows the watched account", true)
w.check(
  "popup: no dates or launch wording",
  !DATES.test(await text(popup)),
  (await text(popup)).match(DATES)?.[0]
)
await w.shot(popup, "04-popup-connecting")
await popup.close()

process.exit(failedFirst + (await w.finish()))
