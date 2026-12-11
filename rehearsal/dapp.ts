// D8: drive the dApp connection (WALLET-DAPP-API.md) from a test page served as localnet.siltapp.io against a
// Silt v2 dev node, with a throwaway wallet. It reads the chain and never submits: the signing
// and submitting path is the same review panel the wallet's own screens use (shots.ts).
//
//   node scripts/build-silt.mjs && cd rehearsal
//   EP=ws://127.0.0.1:29971 CHROMIUM=… node dapp.ts
import { mkdirSync, rmSync } from "node:fs"
import { type BrowserContext, chromium, type Page } from "../node_modules/playwright-core/index.mjs"

const EXT =
  process.env.EXT ?? new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname
const OUT = process.env.OUT ?? new URL("./screenshots-dapp", import.meta.url).pathname
const PROFILE = new URL("./.chrome-profile-dapp", import.meta.url).pathname
const NODE = process.env.EP ?? "ws://127.0.0.1:39944"
const PASSWORD = "test-wallet-password"
rmSync(PROFILE, { recursive: true, force: true })
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

let n = 0
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-${name}.png` })
}
const settle = (page: Page, text: string | RegExp, timeout = 30_000) =>
  page.getByText(text).first().waitFor({ timeout })
const results: [string, boolean, string][] = []
const check = (name: string, ok: boolean, detail: unknown = "") => {
  results.push([name, ok, typeof detail === "string" ? detail : JSON.stringify(detail)])
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`)
}

// The test page is served by the browser itself on an allowed origin (SITE: localnet.siltapp.io
// by default, or https://testnet.siltapp.io), so this drives the store build unchanged (it
// refuses local http sites). PRESET=testnet uses the wallet's built-in testnet entry, no EP.
const ORIGIN = process.env.SITE ?? "https://localnet.siltapp.io"
const SITE = `${ORIGIN}/wallet-rehearsal-page`
const PRESET = process.env.PRESET

const ctx: BrowserContext = await chromium.launchPersistentContext(PROFILE, {
  executablePath: process.env.CHROMIUM,
  headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  viewport: { width: 1180, height: 860 },
})
await ctx.route(SITE, (r) =>
  r.fulfill({
    contentType: "text/html",
    body: "<!doctype html><title>dapp test</title><h1>dApp test page</h1>",
  })
)
let [sw] = ctx.serviceWorkers()
sw ??= await ctx.waitForEvent("serviceworker")
const id = new URL(sw.url()).host
const url = (p: string) => `chrome-extension://${id}/${p}`
const errors: string[] = []
ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`)))

// ---- a wallet with one v2 account, on the dev node ----
const tab = await ctx.newPage()
for (const p of ctx.pages()) if (p !== tab) await p.close()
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
await tab.getByLabel("Name").fill("Dapp tester")
await tab.getByRole("button", { name: "Create account" }).click()
await settle(tab, "Your wallet is ready")
await tab.goto(url("dashboard.html#/settings"))
if (PRESET) await tab.getByLabel("Chain").selectOption(PRESET)
else {
  await tab.getByLabel("Chain").selectOption("local")
  await tab.getByLabel("Node address").fill(NODE)
}
await tab.getByRole("button", { name: "Save network" }).click()
await settle(tab, /spec \d+/)
await tab.goto(url("dashboard.html#/receive"))
const address = (await tab.getByTestId("address").innerText()).trim()

// ---- the site ----
const site = await ctx.newPage()
await site.goto(SITE)
const version = await site.evaluate(
  () =>
    (window as unknown as { injectedWeb3?: Record<string, { version: string }> }).injectedWeb3?.[
      "silt-wallet"
    ]?.version
)
check("injectedWeb3['silt-wallet'] is defined", version === "1.0.0", version)
if (process.env.SITE) {
  // The real site on that origin (not served by the test) gets the wallet too.
  const real = await ctx.newPage()
  await real.goto(`${ORIGIN}/portal/`)
  await real.waitForTimeout(2000)
  const realVersion = await real.evaluate(
    () =>
      (window as unknown as { injectedWeb3?: Record<string, { version: string }> }).injectedWeb3?.[
        "silt-wallet"
      ]?.version
  )
  check(`the live ${ORIGIN}/portal/ gets the wallet`, realVersion === "1.0.0", realVersion)
  await real.close()
}

// A local http page gets no wallet in a store build (audit W-M2).
{
  const LOCAL = "http://127.0.0.1:5173"
  await ctx.route(`${LOCAL}/**`, (r) =>
    r.fulfill({ contentType: "text/html", body: "<!doctype html><title>local</title>" })
  )
  const local = await ctx.newPage()
  await local.goto(LOCAL)
  await local.waitForTimeout(1000)
  const injected = await local.evaluate(
    () =>
      !!(window as unknown as { injectedWeb3?: Record<string, unknown> }).injectedWeb3?.[
        "silt-wallet"
      ]
  )
  check("a local http site gets no wallet", !injected)
  await local.close()
}

type W = { injectedWeb3: Record<string, { enable: (n: string) => Promise<unknown> }> }
// Start enable() in the page and keep its promise on window.
await site.evaluate(() => {
  const w = window as unknown as W & { enabling: Promise<unknown>; injected?: unknown }
  w.enabling = w.injectedWeb3["silt-wallet"].enable("Dapp test").then((i) => {
    w.injected = i
    return "ok"
  })
})
const popup = await ctx.waitForEvent("page", { timeout: 15_000 })
await settle(popup, "Connect a site")
await shot(popup, "connect-prompt")
await popup.getByRole("button", { name: "Connect" }).click()
const enabled = await site.evaluate(() =>
  (window as unknown as { enabling: Promise<unknown> }).enabling.catch((e) => e.code)
)
check("enable() resolves after Connect", enabled === "ok", enabled)

type Inj = {
  accounts: {
    get: () => Promise<{ address: string; kind: string }[]>
    subscribe: (cb: (a: unknown[]) => void) => () => void
  }
  silt: {
    network: () => Promise<{ genesisHash: string; specVersion: number }>
    submit: (
      r: unknown,
      cb?: (s: { status: string }) => void
    ) => Promise<{ status: string; error?: { code: string } }>
  }
}
const inj = <T>(fn: (i: Inj) => Promise<T>) =>
  site.evaluate(`(${fn.toString()})(window.injected)`) as Promise<T>

const accounts = await inj((i) => i.accounts.get())
check(
  "accounts.get returns the shared v2 account",
  accounts.length === 1 && accounts[0].address === address && accounts[0].kind === "v2",
  accounts
)
const network = await inj((i) => i.silt.network())
check(
  "silt.network gives the node's genesis",
  /^0x[0-9a-f]{64}$/.test(network.genesisHash),
  network
)

const submit = (request: Record<string, unknown>) =>
  site.evaluate(
    `window.injected.silt.submit(${JSON.stringify(request)}).catch((e) => ({ thrown: e.code }))`
  ) as Promise<{ status: string; error?: { code: string; message: string } }>
const base = { address, genesisHash: network.genesisHash }

let r = await submit({
  ...base,
  call: { pallet: "Balances", method: "transfer_keep_alive", args: { dest: address, value: "1" } },
})
check("a transfer from a site is refused (UnsupportedCall)", r.error?.code === "UnsupportedCall", r)
r = await submit({ ...base, call: { pallet: "Sudo", method: "sudo", args: {} } })
check("Sudo is refused (UnsupportedCall)", r.error?.code === "UnsupportedCall", r)
r = await submit({
  ...base,
  genesisHash: `0x${"11".repeat(32)}`,
  call: { pallet: "Staking", method: "chill", args: {} },
})
check("another chain's genesis is refused (WrongNetwork)", r.error?.code === "WrongNetwork", r)
r = await submit({
  ...base,
  address: "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY",
  call: { pallet: "Staking", method: "chill", args: {} },
})
check("an account not shared is refused (UnknownAccount)", r.error?.code === "UnknownAccount", r)

// Bad args: shown as refused in the wallet window, failed with BadArgs.
const bad = submit({
  ...base,
  call: { pallet: "Staking", method: "bond", args: { value: "1", payee: "Staked", sneaky: 1 } },
})
const badWin = await ctx.waitForEvent("page", { timeout: 15_000 })
await settle(badWin, "Request refused")
await shot(badWin, "bad-args")
r = await bad
check(
  "extra arguments are refused (BadArgs)",
  r.status === "failed" && r.error?.code === "BadArgs",
  r
)
await badWin
  .getByRole("button", { name: "Close" })
  .click()
  .catch(() => {})

// A real staking request: the wallet's own decoding, then the user cancels. The account holds
// no SILT, so the wallet blocks it and the site hears InsufficientFee.
const statuses: string[] = []
await site.exposeFunction("onStatus", (s: { status: string }) => statuses.push(s.status))
await site.evaluate(
  `void (window.pendingBond = window.injected.silt.submit(${JSON.stringify({
    ...base,
    call: { pallet: "Staking", method: "bond", args: { value: "1000000000", payee: "Staked" } },
    memo: "Stake 1 SILT from siltapp",
  })}, (s) => window.onStatus(s)))`
)
const win = await ctx.waitForEvent("page", { timeout: 15_000 })
await settle(win, "Review a request")
await settle(win, "Stake 1 SILT for nominating")
await shot(win, "bond-review")
const title = await win.getByRole("heading", { name: "Stake 1 SILT for nominating" }).count()
check("the review shows the wallet's own decoding", title === 1)
check(
  "the site's memo is shown as a note from the site",
  (await win.getByText("Stake 1 SILT from siltapp").count()) === 1
)
await settle(win, "Not enough SILT")
const signDisabled = await win.getByRole("button", { name: "Confirm and sign" }).isDisabled()
check("signing is blocked without SILT for the fee", signDisabled)
await win.getByRole("button", { name: "Cancel" }).click()
r = (await site.evaluate("window.pendingBond")) as typeof r
check("cancel while short of SILT → InsufficientFee", r.error?.code === "InsufficientFee", r)
check("onStatus saw awaiting-approval first", statuses[0] === "awaiting-approval", statuses)

// Audit W-M1: a site sending staking rewards to someone else's account gets a red warning.
{
  const OTHER = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
  const pending = submit({
    ...base,
    call: { pallet: "Staking", method: "set_payee", args: { payee: { Account: OTHER } } },
  })
  const w = await ctx.waitForEvent("page", { timeout: 15_000 })
  await settle(w, "Review a request")
  await settle(w, "not one of your accounts")
  await shot(w, "payee-elsewhere")
  check(
    "rewards to another account carry a warning",
    (await w.getByText(/send all your future staking rewards to 5Grwva/).count()) === 1
  )
  await w.getByRole("button", { name: "Cancel" }).click()
  r = await pending
  check("…and the user can decline it", !!r.error, r)
}

// Revoke: subscribe sees [] and later calls are Unauthorized.
await site.evaluate(() => {
  const w = window as unknown as { injected: Inj; seen: unknown[][] }
  w.seen = []
  w.injected.accounts.subscribe((a) => w.seen.push(a))
})
await tab.goto(url("dashboard.html#/sites"))
await settle(tab, ORIGIN)
await shot(tab, "connected-sites")
await tab.getByRole("button", { name: "Disconnect" }).click()
await settle(tab, "No sites are connected")
await site.waitForTimeout(800)
const seen = (await site.evaluate("window.seen")) as unknown[][]
check(
  "revoke pushes [] to accounts.subscribe",
  seen.length >= 2 && seen[seen.length - 1].length === 0,
  seen
)
const after = await site.evaluate("window.injected.accounts.get().then(() => 'ok', (e) => e.code)")
check("after revoke, calls are Unauthorized", after === "Unauthorized", after)

check("no page errors", errors.length === 0, errors)
await ctx.close()
const failed = results.filter(([, ok]) => !ok)
console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots: ${OUT}`)
process.exit(failed.length ? 1 : 0)
