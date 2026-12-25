// 4.4.3: a new wallet's words are shown even when the wallet accepts mainnet in the middle of
// onboarding. In 4.4.2 the screens started over when the first mainnet check finished, the words
// were lost before they were shown, and the wallet went straight to the portfolio (found Dec 19,
// after launch). Here the signed genesis files are held back until the password is set, so the
// check always lands on the words screen. Live mainnet, reads only.
//
//   CHROMIUM=… EXT=<unpacked build> [SHOTS=dir] node onboard443.ts
import type { Route } from "../node_modules/playwright-core/index.mjs"
import { openWallet, PASSWORD } from "./wallet.ts"

const { ctx, tab, url, shot, check, finish } = await openWallet("onboard443")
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
await tab.waitForURL(/recovery-phrase/, { timeout: 30_000 })
check("the words screen opens", true)
check("mainnet isn't accepted yet", (await accepted()) === undefined)

// now let the files through: the wallet accepts mainnet while the words screen is open
hold = false
for (const r of held.splice(0)) await r.continue()
let took = 0
while (took < 90 && !(await accepted())) {
  await tab.waitForTimeout(1000)
  took++
}
check("mainnet is accepted while the words screen is open", !!(await accepted()), `${took} s`)
await tab.waitForTimeout(3000)
check("still on the words screen", /recovery-phrase/.test(tab.url()), tab.url())
await shot(tab, "1-words-screen")
await tab.getByTestId("mnemonic-reveal-hint").click({ timeout: 10_000 })
const words = await tab.locator("span.notranslate").allInnerTexts()
check("24 words are shown", words.filter((w) => w.trim()).length === 24, String(words.length))
await tab.getByTestId("onboarding-backup-later-button").click()
await tab.waitForURL(/dashboard\.html#\/portfolio/, { timeout: 30_000 })
check("then the portfolio", true)
process.exit((await finish()) ? 1 : 0)
