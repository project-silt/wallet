// 4.5.0, the popup's site bar, on the live siltapp.io and testnet.siltapp.io pages with a throwaway
// wallet. Reads only: nothing is signed or sent.
//
// Headless Chrome can't open the toolbar popup (openPopup answers "ok" and shows nothing), so the
// popup is the built popup.html in a page of its own, and the one stand-in is its tab lookup:
// chrome.tabs.query answers with the site's address, as Chrome does for a popup opened by a click
// on the wallet's icon (activeTab). Everything else is real: the built extension, its background,
// the account, the live sites and their wallet bridge. The click itself needs one look in Chrome.
//
//   node scripts/build-silt.mjs --output <dir> && cd rehearsal
//   CHROMIUM=… EXT=<dir> KEEP=<private dir> [SHOTS=dir] node sitebar450.ts
import { readFileSync } from "node:fs"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { makeAccount } from "./account42.ts"
import { openWallet } from "./wallet.ts"

const ext = process.env.EXT
if (!ext) throw new Error("EXT=<unpacked build> is required")
const wallet = await openWallet("sitebar450", process.env.SHOTS, ext)
const { ctx, url, shot, check, finish } = wallet
let [sw] = ctx.serviceWorkers()
sw ??= await ctx.waitForEvent("serviceworker")

const manifest = JSON.parse(readFileSync(`${ext}/manifest.json`, "utf8"))
check(
  "manifest: activeTab added, no tabs permission",
  manifest.permissions.includes("activeTab") && !manifest.permissions.includes("tabs"),
  JSON.stringify(manifest.permissions)
)

// a fresh throwaway phrase, kept in KEEP (a private folder); never funded
await makeAccount(wallet, "My account")

/** the popup over a tab showing `site` (undefined: Chrome gave no address) */
async function popupOver(site: string | undefined): Promise<Page> {
  const p = await ctx.newPage()
  await p.setViewportSize({ width: 400, height: 600 })
  await p.addInitScript((u) => {
    const tabs = chrome.tabs as unknown as { query: () => Promise<unknown[]> }
    tabs.query = async () => [{ id: 1, active: true, url: u ?? undefined, title: "site" }]
  }, site ?? null)
  await p.goto(url("popup.html#/portfolio"))
  await p.getByText("My account").first().waitFor({ timeout: 30_000 })
  return p
}
const barText = async (p: Page) => {
  const bar = p.locator("[data-testid=site-bar]").first()
  return (await bar.count()) ? ((await bar.innerText()) ?? "").replace(/\s+/g, " ") : ""
}
const sites = async () =>
  (await sw.evaluate(
    async () => (await chrome.storage.local.get("siltSites")).siltSites ?? {}
  )) as Record<string, { accounts: string[] }>

// The cause on a live Silt site: Chrome gives the wallet no address for it without a grant.
const live = await ctx.newPage()
await live.goto("https://testnet.siltapp.io/")
const seen = await sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.url ?? null))
check(
  "without a click on the icon, Chrome gives the wallet no site address (the old popup's view)",
  !seen.some((u) => u?.includes("siltapp.io")),
  JSON.stringify(seen)
)
await live.close()

for (const origin of ["https://siltapp.io", "https://testnet.siltapp.io"]) {
  const host = new URL(origin).host
  const site = await ctx.newPage()
  await site.goto(`${origin}/`)
  const before = await site.evaluate(() =>
    (window as unknown as { injectedWeb3?: Record<string, unknown> }).injectedWeb3?.["silt-wallet"]
      ? "bridge"
      : "none"
  )
  check(`${host}: the wallet's bridge is on the live page`, before === "bridge", before)

  const p = await popupOver(`${origin}/`)
  const first = await barText(p)
  check(
    `${host}: the bar shows Not connected and the site`,
    /Not connected/.test(first) && first.includes(host),
    first
  )
  await shot(p, `${host}-not-connected`)

  await p.locator("[data-testid=site-bar]").first().click()
  const choose = p.getByText("Choose the accounts to connect to")
  await choose.waitFor()
  const named = (await choose.innerText()).replace(/\s+/g, " ")
  check(`${host}: the drawer names the site`, named.endsWith(` ${host}`), named)
  await p.waitForTimeout(600) // the drawer slides in
  await shot(p, `${host}-drawer`)
  await p
    .getByRole("button", { name: /My account/ })
    .last()
    .click()
  await p.waitForTimeout(500)
  const stored = (await sites())[origin]
  check(
    `${host}: connected from the wallet with the one account`,
    stored?.accounts.length === 1,
    JSON.stringify(stored)
  )
  await p.keyboard.press("Escape")
  await p.reload()
  await p.getByText("My account").first().waitFor()
  const after = await barText(p)
  check(
    `${host}: the bar now shows the account and the site`,
    after.includes("My account") && after.includes(host),
    after
  )
  await shot(p, `${host}-connected`)

  const windowsBefore = ctx.pages().length
  const said = await site.evaluate(async () => {
    const w = window as unknown as {
      injectedWeb3: Record<
        string,
        { enable: (n: string) => Promise<{ accounts: { get: () => Promise<unknown[]> } }> }
      >
    }
    const injected = await Promise.race([
      w.injectedWeb3["silt-wallet"].enable("site bar rehearsal"),
      new Promise<null>((r) => setTimeout(() => r(null), 8000)),
    ])
    if (!injected) return "no answer (a prompt?)"
    return `accounts ${(await injected.accounts.get()).length}`
  })
  check(
    `${host}: the site finds itself connected, with no second prompt`,
    said === "accounts 1",
    said
  )
  check(
    `${host}: no wallet window opened`,
    ctx.pages().length === windowsBefore,
    String(ctx.pages().length)
  )
  await p.close()
  await site.close()
}

// Another website: Not connected, and it can't connect.
const other = await popupOver("https://example.com/page")
const otherBar = await barText(other)
check(
  "example.com: the bar shows Not connected and the site",
  /Not connected/.test(otherBar) && otherBar.includes("example.com"),
  otherBar
)
await other.locator("[data-testid=site-bar]").first().click()
await other.getByText("can't connect to Silt Wallet").waitFor()
await other.waitForTimeout(600) // the drawer slides in
check(
  "example.com: pressing it says it can't connect, with no switches",
  (await other.getByText("Connect all").count()) === 0
)
await shot(other, "example-cant-connect")
check("example.com: nothing stored", !(await sites())["https://example.com"])
await other.close()

for (const u of ["chrome://newtab/", undefined]) {
  const p = await popupOver(u)
  const t = await barText(p)
  check(`${u ?? "no address"}: no bar`, t === "", t)
  await p.close()
}

const failed = await finish()
console.log(`\n${failed ? `${failed} FAILED` : "all ok"}`)
process.exit(failed ? 1 : 0)
