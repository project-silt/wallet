// Drive Silt Wallet v2 against the private dev node with throwaway wallets and screenshot every screen.
import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { mkdirSync, rmSync } from "node:fs"
import { entropyToMnemonic } from "../node_modules/@scure/bip39/index.js"
import { wordlist } from "../node_modules/@scure/bip39/wordlists/english.js"
import { type BrowserContext, chromium, type Page } from "../node_modules/playwright-core/index.mjs"
import { alice, client, devSend } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"

const EXT = new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname
const OUT = process.env.OUT ?? new URL("./screenshots", import.meta.url).pathname
const PROFILE = new URL("./.chrome-profile", import.meta.url).pathname
const NODE = process.env.EP ?? "ws://127.0.0.1:39944"
const PASSWORD = "test-wallet-password"
const G = 1_000_000_000n
rmSync(PROFILE, { recursive: true, force: true })
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

let n = 0
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(700)
  const file = `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`
  await page.screenshot({ path: file, fullPage: false })
}
const settle = (page: Page, text: string | RegExp, timeout = 30_000) =>
  page.getByText(text).first().waitFor({ timeout })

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
const logErr = (p: Page) =>
  p.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 400)))
ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`)))

const useAccount = async (page: Page, name: string) => {
  await page.goto(url("dashboard.html#/accounts"))
  const card = page
    .locator("div.rounded-2xl", { hasText: name })
    .filter({ has: page.getByRole("button", { name: "Rename" }) })
    .first()
  await card.getByRole("button", { name: "Use", exact: true }).click()
  await page.waitForTimeout(500)
}

// ---- onboarding (full tab) ----
const tab = await ctx.newPage()
tab.on("pageerror", (e) => errors.push(`tab: ${e.message}`))
logErr(tab)
for (const p of ctx.pages()) if (p !== tab) await p.close()
await tab.goto(url("onboarding.html"))
await settle(tab, "Create a new account")
await shot(tab, "onboarding-welcome")
await tab.getByRole("button", { name: "Create a new account" }).click()
await tab.getByRole("heading", { name: "Choose a password" }).waitFor()
await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
await tab.getByLabel("Confirm password").fill(PASSWORD)
await shot(tab, "onboarding-password")
await tab.getByRole("button", { name: "Continue" }).click()
await tab.getByRole("heading", { name: "Your recovery phrase" }).waitFor()
await shot(tab, "onboarding-recovery-phrase")
const words = (await tab.locator("[data-testid=phrase] li").allInnerTexts()).map((t) =>
  t.replace(/^\d+\.\s*/, "").trim()
)
await tab.getByRole("button", { name: "I wrote them down" }).click()
await tab.getByRole("heading", { name: "Check your phrase" }).waitFor()
for (const label of await tab
  .locator("label span")
  .filter({ hasText: /^Word \d+$/ })
  .allInnerTexts()) {
  const i = Number(label.trim().replace(/^Word\s+/i, "")) - 1

  await tab.getByLabel(label, { exact: true }).fill(words[i])
}
await shot(tab, "onboarding-verify-phrase")
await tab.getByRole("button", { name: "Continue" }).click()
await tab.getByLabel("Name").fill("Test wallet")
await shot(tab, "onboarding-name-account")
await tab.getByRole("button", { name: "Create account" }).click()
await settle(tab, "Your wallet is ready")
await shot(tab, "onboarding-done")

// ---- settings: point at the private dev node ----
await tab.goto(url("dashboard.html#/settings"))
await settle(tab, "Network")
await shot(tab, "settings-mainnet-no-node")
await tab.getByLabel("Chain").selectOption("local")
await tab.getByLabel("Node address").fill(NODE)
await tab.getByRole("button", { name: "Save network" }).click()
await settle(tab, /spec \d+/)
await shot(tab, "settings-local-node")

// ---- receive: read the new address ----
await tab.goto(url("dashboard.html#/receive"))
const address = (await tab.getByTestId("address").innerText()).trim()
await shot(tab, "receive")

// fund the throwaway account from the dev chain's //Alice
await devSend(alice, transferSilt(address, 25n * G))

// ---- portfolio ----
await tab.goto(url("dashboard.html#/"))
await settle(tab, "25")
await shot(tab, "portfolio-silt-only")

// ---- trade: buy alpha by taking the best asks, staked to the top validator ----
await tab.goto(url("dashboard.html#/trade"))
await tab.getByLabel("Market").selectOption("2")
await settle(tab, "Size β")
await shot(tab, "trade-order-book")
await tab.getByRole("tab", { name: "Take best offers" }).click()
await tab.getByLabel("Spend (SILT)").fill("0.08")
await shot(tab, "trade-buy-take-best")
await tab.getByRole("button", { name: "Review order" }).click()
await settle(tab, /SILT$/)
await tab.getByText("Network fee").waitFor()
await tab.waitForTimeout(1500)
await shot(tab, "trade-buy-review")
await tab.getByRole("button", { name: "Confirm and sign" }).click()
await settle(tab, "Done. The transaction is in a block.", 90_000)
await shot(tab, "trade-buy-done")
await tab.getByRole("button", { name: "Close" }).click()

// ---- resting limit sell (from staked alpha) then cancel it ----
await tab.getByRole("tab", { name: "Sell β" }).click()
await tab.getByRole("tab", { name: "Limit" }).click()
await tab.getByLabel("Sell from").selectOption({ index: 1 })
await tab.getByLabel("Sell (β)").fill("0.02")
await tab.getByLabel("Price (SILT per β)").fill("0.75")
await shot(tab, "trade-limit-sell")
await tab.getByRole("button", { name: "Review order" }).click()
await tab.waitForTimeout(1500)
await shot(tab, "trade-limit-sell-review")
await tab.getByRole("button", { name: "Confirm and sign" }).click()
await settle(tab, "Done. The transaction is in a block.", 90_000)
await tab.getByRole("button", { name: "Close" }).click()
await settle(tab, /Sell β at 0\.75/)
await tab.getByText("My orders on SN2").scrollIntoViewIfNeeded()
await shot(tab, "trade-my-orders")
await tab.getByRole("button", { name: "Cancel" }).last().click()
await tab.waitForTimeout(1500)
await shot(tab, "trade-cancel-review")
await tab.getByRole("button", { name: "Confirm and sign" }).click()
await settle(tab, "Done. The transaction is in a block.", 90_000)
await tab.getByRole("button", { name: "Close" }).click()

// ---- portfolio with alpha ----
await tab.goto(url("dashboard.html#/"))
await settle(tab, "Subnet 2")
await shot(tab, "portfolio-with-alpha")

// ---- unstake some alpha to free, then stake part of it back ----
await tab.goto(url("dashboard.html#/stake"))
await tab.getByRole("tab", { name: "Unstake" }).click()
await tab.getByLabel("Subnet").selectOption("2")
await tab.getByLabel("Amount (β)").fill("0.03")
await shot(tab, "unstake")
await tab.getByRole("button", { name: "Review" }).click()
await tab.waitForTimeout(1500)
await shot(tab, "unstake-review")
await tab.getByRole("button", { name: "Confirm and sign" }).click()
await settle(tab, "Done. The transaction is in a block.", 90_000)
await tab.getByRole("button", { name: "Close" }).click()
await tab.getByRole("tab", { name: "Stake", exact: true }).click()
await tab.getByLabel("Amount (β)").fill("0.01")
await shot(tab, "stake")
await tab.getByRole("button", { name: "Review" }).click()
await tab.waitForTimeout(1500)
await tab.getByRole("button", { name: "Confirm and sign" }).click()
await settle(tab, "Done. The transaction is in a block.", 90_000)
await shot(tab, "stake-done")
await tab.getByRole("button", { name: "Close" }).click()

// ---- send SILT, then free alpha ----
await tab.goto(url("dashboard.html#/send"))
await tab.getByLabel("To").fill(alice.ss58Address)
await tab.getByLabel("Amount").fill("1.5")
await shot(tab, "send-silt")
await tab.getByRole("button", { name: "Review" }).click()
await tab.waitForTimeout(1500)
await shot(tab, "send-silt-review")
await tab.getByRole("button", { name: "Confirm and sign" }).click()
await settle(tab, "Done. The transaction is in a block.", 90_000)
await shot(tab, "send-silt-done")
await tab.getByRole("button", { name: "Close" }).click()
await tab.getByLabel("Asset").selectOption("2")
await tab.getByLabel("To").fill(alice.ss58Address)
await tab.getByLabel("Amount").fill("0.005")
await shot(tab, "send-free-alpha")
await tab.getByRole("button", { name: "Review" }).click()
await tab.waitForTimeout(1500)
await tab.getByRole("button", { name: "Confirm and sign" }).click()
await settle(tab, "Done. The transaction is in a block.", 90_000)
await tab.getByRole("button", { name: "Close" }).click()

// ---- seat: key and proof of possession come from the node ----
await tab.goto(url("dashboard.html#/seat"))
await settle(tab, "Consensus seat")
await shot(tab, "seat-before")
const node = ["exec", "silt-wallet-v2-devnode", "/n/node-subtensor"]
const ks = ["-d", `/tmp/wallet-seat-${Date.now()}`, "--chain", "dev"]
const gen = execFileSync("docker", [...node, "seat-key", "generate", ...ks], { encoding: "utf8" })
const keyHash = gen
  .split("\n")
  .find((l) => l.startsWith("key_hash"))!
  .split(/\s+/)
  .pop()!
const pub = gen
  .split("\n")
  .find((l) => l.startsWith("public"))!
  .split(/\s+/)
  .pop()!
const genesis = await client.genesisHash()
const pop = execFileSync(
  "docker",
  [
    ...node,
    "seat-key",
    "sign-pop",
    "--key-hash",
    keyHash,
    "--account",
    address,
    "--genesis",
    genesis,
    ...ks,
  ],
  { encoding: "utf8" }
).trim()
await tab.getByLabel("Key hash (optional, fills the command)").fill(keyHash)
await tab.getByLabel("Seat public key (1952-byte ML-DSA-65, hex)").fill(pub)
await tab.getByLabel("Proof of possession (3309 bytes, hex)").fill(pop)
await shot(tab, "seat-bond-form")
await tab.getByRole("button", { name: "Review bond" }).click()
await tab.waitForTimeout(1500)
await shot(tab, "seat-bond-review")
await tab.getByRole("button", { name: "Confirm and sign" }).click()
await settle(tab, "Done. The transaction is in a block.", 90_000)
await tab.getByRole("button", { name: "Close" }).click()
await settle(tab, /Your seat #\d+/)
await shot(tab, "seat-bonded")

// ---- activity ----
await tab.goto(url("dashboard.html#/activity"))
await settle(tab, "Bond a consensus seat")
await shot(tab, "activity-from-this-wallet")

// ---- accounts: import a legacy phrase, watch a mainnet address ----
const legacyWords = entropyToMnemonic(randomBytes(32), wordlist)
await tab.goto(url("dashboard.html#/accounts/add"))
await shot(tab, "account-add-new")
await tab.getByRole("tab", { name: "Import" }).click()
await tab.getByRole("tab", { name: "Legacy phrase" }).click()
await tab.getByLabel("Recovery phrase").fill(legacyWords)
await tab.getByLabel("Name").fill("Legacy test (3.x)")
await tab.getByRole("button", { name: "Check" }).click()
await settle(tab, "Address:")
await shot(tab, "account-import-legacy-phrase")
await tab.getByRole("button", { name: "Import this account" }).click()
await settle(tab, "Legacy test (3.x)")
await tab.goto(url("dashboard.html#/accounts/add"))
await tab.getByRole("tab", { name: "Import" }).click()
await tab.getByRole("tab", { name: "3.x backup file" }).click()
await shot(tab, "account-import-3x-backup")
await tab.getByRole("tab", { name: "Watch" }).click()
const r = await fetch("https://rpc.siltnetwork.org/history/v1/blocks/1000").then((x) => x.json())
const { encodeAddress } = await import("../node_modules/@polkadot/util-crypto/index.js")
const watched = encodeAddress(r.block.reward.account, 42)
await tab.getByLabel("Silt address").fill(watched)
await tab.getByLabel("Name").fill("Mainnet miner (watch)")
await shot(tab, "account-watch")
await tab.getByRole("button", { name: "Watch" }).last().click()
await settle(tab, "Mainnet miner (watch)")
await shot(tab, "accounts")

// legacy account not carried over by the migration: show why its v1 key can't sign here
const legacyAddress = await tab
  .locator("span.font-mono")
  .filter({ hasText: /^5/ })
  .nth(1)
  .innerText()
await devSend(alice, transferSilt(legacyAddress.trim(), 2n * G))
await useAccount(tab, "Legacy test (3.x)")
await tab.goto(url("dashboard.html#/send"))
await tab.getByLabel("To").fill(alice.ss58Address)
await tab.getByLabel("Amount").fill("0.5")
await tab.getByRole("button", { name: "Review" }).click()
await settle(tab, /wasn't carried over to Silt v2|doesn't accept Silt v1 account signatures/)
await shot(tab, "legacy-account-signing-notice")

// watched account: mainnet history
await useAccount(tab, "Mainnet miner (watch)")
await tab.goto(url("dashboard.html#/activity"))
await tab.getByRole("tab", { name: "Mainnet history" }).click()
await settle(tab, /Silt mainnet history to block/, 30_000).catch(() => {})
await shot(tab, "activity-mainnet-history")
await tab.goto(url("dashboard.html#/"))
await shot(tab, "portfolio-watch-only")

// back to the test wallet
await useAccount(tab, "Test wallet")
await tab.goto(url("dashboard.html#/about"))
await shot(tab, "about")
await tab.goto(url("dashboard.html#/settings"))
await shot(tab, "settings")

// ---- popup (400 x 600) ----
const popup = await ctx.newPage()
await popup.setViewportSize({ width: 400, height: 600 })
for (const [route, name, wait] of [
  ["#/", "popup-portfolio", "Subnet 2"],
  ["#/trade", "popup-trade", "Last trade"],
  ["#/stake", "popup-stake", "Staked with"],
  ["#/activity", "popup-activity", "Activity"],
  ["#/send", "popup-send", "Asset"],
  ["#/receive", "popup-receive", "Copy address"],
  ["#/seat", "popup-seat", "Your seat"],
  ["#/settings", "popup-more", "Accounts"],
  ["#/accounts", "popup-accounts", "Test wallet"],
  ["#/about", "popup-about", "Built on Talisman"],
] as const) {
  await popup.goto(url(`popup.html?embedded${route}`))
  await settle(popup, wait).catch(() => {})
  await shot(popup, name)
}
await popup
  .getByRole("button", { name: "Lock now" })
  .click()
  .catch(async () => {
    await popup.goto(url("popup.html?embedded#/settings"))
    await popup.getByRole("button", { name: "Lock now" }).click()
  })
await popup.goto(url("popup.html?embedded#/"))
await settle(popup, "Unlock")
await shot(popup, "popup-locked")
await tab.goto(url("dashboard.html#/"))
await settle(tab, "Unlock")
await shot(tab, "dashboard-locked")
await ctx.close()
client.close()
