// 4.4.3: when mainnet is accepted after a wait, the open pages don't start over. 4.4.2 started them
// over, which closed whatever window was open: here the recovery-words backup in Settings, with the
// words showing (found Dec 19, when backup441 failed). The signed genesis files are held back
// until that window is open, then let through. The portfolio must still connect afterwards, and a
// move to the testnet must still start the pages over. Live mainnet, reads only.
//
//   CHROMIUM=… EXT=<unpacked build> [SHOTS=dir] node accept443.ts
import type { Route } from "../node_modules/playwright-core/index.mjs"
import { chooseTestnet, openWallet, PASSWORD } from "./wallet.ts"

const { ctx, tab, url, shot, check, finish } = await openWallet("accept443")
const held: Route[] = []
let hold = true
await ctx.route(
  /siltnetwork\.org\/mainnet-genesis|githubusercontent\.com\/.*mainnet-genesis/,
  (r) => (hold ? held.push(r) : r.continue())
)
const accepted = () =>
  tab.evaluate(async () => (await chrome.storage.local.get("siltMainnet")).siltMainnet as unknown)

await tab.setViewportSize({ width: 1280, height: 800 })
await tab.goto(url("onboarding.html"))
await tab.getByTestId("onboarding-new-wallet-button").click()
await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
await tab.getByLabel("Repeat password").fill(PASSWORD)
await tab.getByTestId("onboarding-password-confirm-button").click()
await tab.getByTestId("onboarding-backup-later-button").click({ timeout: 30_000 })
await tab.waitForURL(/dashboard\.html#\/portfolio/, { timeout: 30_000 })

// Settings → Recovery words → Back up → password → the words
await tab.goto(url("dashboard.html#/settings/mnemonics"))
await tab.getByRole("button", { name: "Back up", exact: true }).first().click()
await tab.getByRole("button", { name: "Acknowledge and continue" }).click()
await tab.locator("input[type=password]").last().fill(PASSWORD)
await tab.getByRole("button", { name: "Show recovery words" }).click()
await tab.getByTestId("mnemonic-reveal-hint").click()
const box = tab.getByTestId("backup-confirm-checkbox")
await box.waitFor({ timeout: 10_000 })
check("the backup window is open, words shown", true)
check("mainnet isn't accepted yet", (await accepted()) === undefined)

// now let the files through: the wallet accepts mainnet while the window is open
hold = false
for (const r of held.splice(0)) await r.continue()
let took = 0
while (took < 90 && !(await accepted())) {
  await tab.waitForTimeout(1000)
  took++
}
check("mainnet is accepted while the window is open", !!(await accepted()), `${took} s`)
await tab.waitForTimeout(5000)
await shot(tab, "1-after-accepted")
check("the backup window is still open", (await box.count()) === 1)
check("its words still shown", (await tab.locator("span.notranslate").count()) >= 24)

// the rest of the wallet uses the accepted mainnet without a reload
await tab.keyboard.press("Escape")
await tab.goto(url("dashboard.html#/portfolio"))
const connected = await tab
  .getByText("Connecting to Silt…")
  .first()
  .waitFor({ state: "detached", timeout: 60_000 })
  .then(
    () => true,
    () => false
  )
await tab.waitForTimeout(3000)
await shot(tab, "2-portfolio")
check("the portfolio connects to mainnet", connected)
await tab.goto(url("dashboard.html#/settings/network"))
const status = tab.getByTestId("network-status")
const live = await status
  .getByText("Connected")
  .waitFor({ timeout: 60_000 })
  .then(
    () => true,
    () => false
  )
check("Settings, Network: connected", live, (await status.innerText()).replace(/\s+/g, " "))

// another network still starts the pages over: a page opened on mainnet shows the testnet after
const other = await ctx.newPage()
await other.goto(url("dashboard.html#/portfolio"))
await other.waitForTimeout(3000)
await chooseTestnet(tab, url)
const moved = await other
  .getByText("TESTNET", { exact: false })
  .first()
  .waitFor({ timeout: 30_000 })
  .then(
    () => true,
    () => false
  )
await shot(other, "3-other-page-testnet")
check("a page open on mainnet follows to the testnet", moved)
process.exit((await finish()) ? 1 : 0)
