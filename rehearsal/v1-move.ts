// The Silt Wallet 3 → 4 move on a Silt v2 chain whose genesis carried the v1 account over:
// 1. a fresh wallet takes the 3.x recovery phrase through the welcome screen's "Silt Wallet 3"
//    option, shows the same address and the chain balance, and its "Start earning" card can be
//    dismissed (and stays dismissed);
// 2. a second fresh wallet takes the 3.x backup file the same way, then stakes through the card:
//    amount pre-filled (free SILT minus 0.1), validator ticked, the normal two-step review.
//
//   V1_WORDS="<24 words>" V1_BACKUP=<3.x backup .json> V1_BACKUP_PASSWORD=… V1_ADDRESS=5… \
//   EP=ws://127.0.0.1:29981 CHROMIUM=… node v1-move.ts
// Use a backup exported by the real Silt Wallet 3.x. On dev chains the public v1 test account
// (seed 0x01..0x20, 5D6FeUc…) is carried over by every preset.
import { mkdirSync, rmSync } from "node:fs"
import { type BrowserContext, chromium, type Page } from "../node_modules/playwright-core/index.mjs"
import { client } from "./devtx.ts"
import { siltBalance } from "./lib/reads.ts"
import { stakingAccount, stakingChain } from "./lib/staking.ts"
import { formatAmount } from "./lib/units.ts"

const EXT =
  process.env.EXT ?? new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname
const OUT = process.env.OUT ?? new URL("./screenshots-v1-move", import.meta.url).pathname
const NODE = process.env.EP ?? "ws://127.0.0.1:29981"
const WORDS = process.env.V1_WORDS ?? ""
const BACKUP = process.env.V1_BACKUP ?? ""
const BACKUP_PASSWORD = process.env.V1_BACKUP_PASSWORD ?? ""
const ADDRESS = process.env.V1_ADDRESS ?? ""
const PASSWORD = "test-wallet-password"
const RESERVE = 100_000_000n
if (!WORDS || !BACKUP || !BACKUP_PASSWORD || !ADDRESS)
  throw new Error("Set V1_WORDS, V1_BACKUP, V1_BACKUP_PASSWORD, V1_ADDRESS")

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
let n = 0
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-${name}.png` })
}
const settle = (page: Page, text: string | RegExp, timeout = 60_000) =>
  page.getByText(text).first().waitFor({ timeout })
const results: [string, boolean][] = []
const check = (name: string, ok: boolean, detail: unknown = "") => {
  results.push([name, ok])
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail, (_k, v) => (typeof v === "bigint" ? v.toString() : v))}`}`
  )
}
const errors: string[] = []
const pages: Page[] = []
const onFatal = async (e: unknown) => {
  console.log("FAIL ", String(e).split("\n")[0])
  for (const [i, p] of pages.entries())
    await p.screenshot({ path: `${OUT}/zz-failure-${i}.png` }).catch(() => {})
  process.exit(1)
}
process.on("uncaughtException", onFatal)
process.on("unhandledRejection", onFatal)

/** A fresh wallet, through the welcome screen's Silt Wallet 3 option up to the import form. */
async function freshWallet(
  profile: string
): Promise<[BrowserContext, Page, (p: string) => string]> {
  rmSync(profile, { recursive: true, force: true })
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROMIUM,
    headless: true,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    viewport: { width: 1280, height: 800 },
  })
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`)))
  let [sw] = ctx.serviceWorkers()
  sw ??= await ctx.waitForEvent("serviceworker")
  const url = (p: string) => `chrome-extension://${new URL(sw.url()).host}/${p}`
  const tab = await ctx.newPage()
  tab.on("pageerror", (e) => errors.push(`${tab.url()}: ${e.message}`))
  for (const p of ctx.pages()) if (p !== tab) await p.close()
  pages.push(tab)
  await tab.goto(url("onboarding.html"))
  await tab.getByRole("button", { name: "I have Silt Wallet 3 or a Silt v1 account" }).click()
  await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await tab.getByLabel("Confirm password").fill(PASSWORD)
  await tab.getByRole("button", { name: "Continue" }).click()
  await settle(tab, "Bring your Silt Wallet 3 account")
  return [ctx, tab, url]
}

/** Check, import, open the wallet on the test node; returns the Portfolio tab. */
async function importAndOpen(tab: Page, url: (p: string) => string, label: string) {
  await tab.getByRole("button", { name: "Check", exact: true }).click()
  await settle(tab, ADDRESS)
  check(`${label}: the preview shows the 3.x address`, (await tab.getByText(ADDRESS).count()) > 0)
  await shot(tab, `${label}-preview`)
  await tab.getByRole("button", { name: "Import this account" }).click()
  await settle(tab, "Your wallet is ready")
  await tab.goto(url("dashboard.html#/settings"))
  await tab.getByLabel("Chain").selectOption("local")
  await tab.getByLabel("Node address").fill(NODE)
  await tab.getByRole("button", { name: "Save network" }).click()
  await settle(tab, /spec \d+/)
  await tab.goto(url("dashboard.html#/"))
  await settle(tab, "Total value")
}

const free = (await siltBalance(client, ADDRESS)).free
const chain0 = await stakingChain(client)
check("the chain holds SILT for the v1 account", free > RESERVE, free)
check(
  "…and it isn't staking yet",
  (await stakingAccount(client, ADDRESS, chain0.activeEra)) === null
)
const expected = formatAmount(free - RESERVE, 9).replace(/,/g, "")

// ---- 1. the 3.x recovery phrase; dismiss the card ----
{
  const [ctx, tab, url] = await freshWallet(
    new URL("./.chrome-profile-v1a", import.meta.url).pathname
  )
  check(
    "the welcome path says same address, same balance",
    (await tab.getByText("Same address, same balance.").count()) === 1
  )
  await shot(tab, "v1-import-screen")
  await tab.getByRole("tab", { name: "Recovery phrase" }).click()
  await tab.getByLabel("Recovery phrase").fill(WORDS)
  await importAndOpen(tab, url, "phrase")
  await tab.waitForFunction(() =>
    /\d/.test(document.querySelector("[data-testid=total]")?.textContent ?? "")
  )
  const total = (await tab.getByTestId("total").innerText()).replace(/[^\d.]/g, "")
  check("the balance carries over", total === formatAmount(free).replace(/[^\d.]/g, ""), {
    total,
    free,
  })
  await settle(tab, "Start earning")
  await shot(tab, "start-earning-card")
  check("the Start earning card shows", (await tab.getByTestId("start-earning").count()) === 1)
  await tab.getByRole("button", { name: "Not now" }).click()
  await tab.waitForTimeout(1000)
  check("Not now hides the card", (await tab.getByTestId("start-earning").count()) === 0)
  await tab.reload()
  await settle(tab, "Total value")
  await tab.waitForTimeout(3000)
  check("…and it stays hidden", (await tab.getByTestId("start-earning").count()) === 0)
  await ctx.close()
}

// ---- 2. the 3.x backup file; stake through the card ----
{
  const [ctx, tab, url] = await freshWallet(
    new URL("./.chrome-profile-v1b", import.meta.url).pathname
  )
  await tab.getByRole("tab", { name: "Backup file" }).click()
  await tab.getByLabel("Backup file").setInputFiles(BACKUP)
  await tab.getByLabel("Backup password").fill(BACKUP_PASSWORD)
  await importAndOpen(tab, url, "file")
  await settle(tab, "Start earning")
  check(
    "the card offers free SILT minus 0.1",
    (await tab.getByTestId("start-earning").innerText()).includes(formatAmount(free - RESERVE)),
    await tab.getByTestId("start-earning").innerText()
  )
  await tab.getByTestId("start-earning").getByRole("button", { name: "Start earning" }).click()
  await settle(tab, "Amount to stake")
  check(
    "the stake form is pre-filled",
    (await tab.getByLabel("Amount to stake").inputValue()) === expected,
    await tab.getByLabel("Amount to stake").inputValue()
  )
  check(
    "a validator is pre-ticked",
    (await tab.locator("input[type=checkbox]:checked").count()) >= 1
  )
  await shot(tab, "stake-form-prefilled")
  await tab.getByRole("button", { name: "Review: stake, then nominate" }).click()
  await settle(tab, /^Stake .* SILT for nominating/)
  await shot(tab, "stake-review")
  await tab.getByRole("button", { name: "Confirm and sign" }).click()
  await settle(tab, "Step 2 of 2", 90_000)
  await settle(tab, /^Nominate \d+ validator/)
  await tab.getByRole("button", { name: "Confirm and sign" }).click()
  await settle(tab, "Done. The transaction is in a block.", 90_000)
  await tab.getByRole("button", { name: "Close" }).click()
  const chain = await stakingChain(client)
  const me = await stakingAccount(client, ADDRESS, chain.activeEra)
  check("the v1 account is bonded", (me?.active ?? 0n) === free - RESERVE, me)
  check("…and nominating", (me?.targets?.length ?? 0) >= 1, me?.targets)
  const left = (await siltBalance(client, ADDRESS)).free
  check("about 0.1 SILT is left for fees", left > 0n && left <= RESERVE, left)
  await settle(tab, /Nominating \d+ validator/)
  await shot(tab, "staking-summary")
  await tab.goto(url("dashboard.html#/"))
  await settle(tab, "Total value")
  await tab.waitForTimeout(3000)
  check("the card is gone once staking", (await tab.getByTestId("start-earning").count()) === 0)
  await ctx.close()
}

check("no page errors", errors.length === 0, errors)
client.close()
const failed = results.filter(([, ok]) => !ok)
console.log(`${results.length - failed.length}/${results.length} passed. Screenshots: ${OUT}`)
process.exit(failed.length ? 1 : 0)
