// 4.5.1 (W7's update condition for Silt Console access): an update from 4.5.0 to 4.5.1 keeps every
// account and setting; the only new permission is "scripting", which Chrome shows no warning for;
// Silt Console's two sites are optional only, so the sites the wallet holds are 4.5.0's (no host
// privilege increase, so Chrome doesn't turn the wallet off); and after the update, with Console not
// allowed, a Console page gets no wallet and no script is registered. A copy of update450.ts.
//
// Packed CRX: headless Chrome for Testing on macOS can't install a packed, off-store CRX (no
// policy, no external-extension folder of our own), so, as update450.ts, the old folder is replaced
// by the new one in place, as Chrome does on update, and the permission and site checks use
// Chrome's own warnings for both manifests. Allowing Console can't be clicked headless either
// (Chrome's dialog), so that is Lee's eye check on the release candidate (W7 point 5).
//
//   OLD=<unpacked 4.5.0> EXT=<unpacked 4.5.1> WORK=<empty folder> CHROMIUM=… [SHOTS=dir] node update451.ts

import { createHash } from "node:crypto"
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs"
import { chromium, type Page } from "../node_modules/playwright-core/index.mjs"
import { throwawayCliKey } from "./clikey443.ts"
import { chooseTestnet, PASSWORD } from "./wallet.ts"

const { OLD, EXT, WORK, SHOTS } = process.env
if (!OLD || !EXT || !WORK) throw new Error("Set OLD, EXT and WORK")
// a public testnet address, only watched; words everyone knows, nothing held on them
const WATCHED = process.env.WATCHED ?? "5Ec6713d5d79Fe52imJRxQ5gk43Z1UEWK5HzmJSwvWEYCpfF"
const WORDS = `${"abandon ".repeat(23)}art`
// a mining account from a command-line key file: a throwaway key made here, never a real one
const MINED = throwawayCliKey()
const live = `${WORK}/extension`
const PORTAL = "https://testnet.siltapp.io"
const CONSOLES = ["https://console.siltapp.io", "https://console.testnet.siltapp.io"]
const SITES = [PORTAL, ...CONSOLES]
const profile = `${WORK}/profile`
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
let failed = 0
const check = (what: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`)
  if (!ok) failed++
}
const open = async (files?: string) => {
  if (files) {
    rmSync(live, { recursive: true, force: true })
    cpSync(files, live, { recursive: true })
  }
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROMIUM,
    headless: true,
    args: [`--disable-extensions-except=${live}`, `--load-extension=${live}`],
  })
  // stand-ins for the sites, so the check needs no network: the wallet's scripts run on them as on
  // the real ones (Chrome matches the address, not the server)
  for (const site of SITES)
    await ctx.route(`${site}/**`, (r) =>
      r.fulfill({ contentType: "text/html", body: "<!doctype html><title>stand-in</title>" })
    )
  let [sw] = ctx.serviceWorkers()
  sw ??= await ctx.waitForEvent("serviceworker")
  const id = new URL(sw.url()).host
  const tab = await ctx.newPage()
  await tab.setViewportSize({ width: 1280, height: 900 })
  const errors: string[] = []
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`)))
  tab.on("pageerror", (e) => errors.push(e.message))
  return { ctx, tab, id, errors, url: (p: string) => `chrome-extension://${id}/${p}` }
}
const storage = (tab: Page) =>
  tab.evaluate(async () =>
    JSON.parse(JSON.stringify(await (globalThis as any).chrome.storage.local.get(null)))
  )
const version = (tab: Page) =>
  tab.evaluate(() => (globalThis as any).chrome.runtime.getManifest().version)
const manifest = (dir: string) => readFileSync(`${dir}/manifest.json`, "utf8")
const hash = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex")

rmSync(WORK, { recursive: true, force: true })
mkdirSync(WORK, { recursive: true })
const old = await open(OLD)
const { tab } = old
try {
  // the old version's first run: welcome, password, then the portfolio with its first account
  await tab.goto(old.url("onboarding.html"))
  await tab.getByTestId("onboarding-new-wallet-button").click()
  await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await tab.getByLabel("Repeat password").fill(PASSWORD)
  await tab.getByTestId("onboarding-password-confirm-button").click()
  // 4.4.3 on: the recovery words come next; 4.4.2 went straight to the portfolio
  await tab.waitForURL(/recovery-phrase|dashboard\.html#\/portfolio/, { timeout: 60_000 })
  if (/recovery-phrase/.test(tab.url())) {
    await tab.getByTestId("onboarding-backup-later-button").click({ timeout: 30_000 })
    await tab.waitForURL(/dashboard\.html#\/portfolio/, { timeout: 60_000 })
  }
  // an account from recovery words
  await tab.goto(old.url("dashboard.html#/accounts/add/mnemonic"))
  await tab.getByPlaceholder("Choose a name").fill("Imported words")
  await tab.getByPlaceholder("Enter your 24 recovery words").fill(WORDS)
  await tab.getByTestId("phrase-account").waitFor({ timeout: 30_000 })
  await tab.getByTestId("account-add-mnemonic-import-button").click()
  await tab.waitForTimeout(4000)
  // a watched address
  await tab.goto(old.url("dashboard.html#/accounts/add/watched"))
  await tab.getByPlaceholder("Choose a name").fill("Watched address")
  await tab.getByPlaceholder("Enter a Silt address").fill(WATCHED)
  await tab.getByRole("button", { name: "Add", exact: true }).click()
  await tab.getByText("Account added").first().waitFor({ timeout: 30_000 })
  // a mining account from a command-line key file, as 4.5.0 offers it: Add your mining account →
  // "Mined with the command line? Use your key file." → the backup file made from it
  await tab.goto(old.url("dashboard.html#/accounts/add/mined"))
  await tab.getByTestId("key-file-link").click()
  await tab.locator("input[type=file]").setInputFiles(MINED.backup)
  await tab.getByPlaceholder("Enter password").fill(MINED.backupPassword)
  await tab.getByRole("button", { name: "Unlock backup file" }).click()
  await tab.getByRole("button", { name: "Import", exact: true }).click({ timeout: 60_000 })
  await tab.waitForTimeout(5000)
  // a setting: the testnet, chosen as a person would
  await chooseTestnet(tab, old.url)
} catch (e) {
  if (SHOTS) await tab.screenshot({ path: `${SHOTS}/old-stopped.png` })
  throw e
}
const from = await version(tab)
const before = await storage(tab)
const accounts = before.keyring.accounts as { address: string; name: string; type: string }[]
console.log(`     ${from} accounts: ${accounts.map((a) => `${a.name} (${a.type})`).join(", ")}`)
check("the old version holds four accounts", accounts.length === 4, from)
check(
  "one of them is watched",
  accounts.some((a) => a.address === WATCHED)
)
check(
  "one of them is the mining account from the key file",
  accounts.some((a) => a.address === MINED.address),
  MINED.address
)
check("the testnet is chosen", JSON.stringify(before.siltNetwork ?? "").includes("testnet"))
if (SHOTS) await tab.screenshot({ path: `${SHOTS}/1-before.png` })
const warnings = (json: string) =>
  tab.evaluate(
    (json) =>
      new Promise<string[]>((done) =>
        (globalThis as any).chrome.management.getPermissionWarningsByManifest(json, done)
      ),
    json
  )
const [was, is] = [await warnings(manifest(OLD)), await warnings(manifest(EXT))]
console.log(`     Chrome warns of, before: ${JSON.stringify(was)}`)
console.log(`     Chrome warns of, after:  ${JSON.stringify(is)}`)
check(
  "the update warns of nothing new",
  is.every((w) => was.includes(w))
)
const asks = (json: string) => {
  const m = JSON.parse(json)
  return [
    ...(m.permissions ?? []),
    ...(m.host_permissions ?? []),
    ...(m.content_scripts ?? []).flatMap((c: any) => c.matches),
  ] as string[]
}
const added = asks(manifest(EXT)).filter((p) => !asks(manifest(OLD)).includes(p))
console.log(`     new in the manifest: ${JSON.stringify(added)}`)
check("the only new permission is scripting", JSON.stringify(added) === '["scripting"]')
const optional = (json: string) => (JSON.parse(json).optional_host_permissions ?? []).sort()
check(
  "Silt Console's two sites are new only as optional sites",
  JSON.stringify(optional(manifest(OLD))) === "[]" &&
    JSON.stringify(optional(manifest(EXT))) === JSON.stringify(CONSOLES.map((o) => `${o}/*`)),
  JSON.stringify(optional(manifest(EXT)))
)
// the sites the wallet holds once installed; optional ones are held only once the person allows them
const sites = (json: string) => {
  const m = JSON.parse(json)
  return [
    ...new Set([
      ...(m.host_permissions ?? []),
      ...(m.content_scripts ?? []).flatMap((c: any) => c.matches),
      ...(m.web_accessible_resources ?? []).flatMap((w: any) => w.matches ?? []),
      ...(m.externally_connectable?.matches ?? []),
    ]),
  ].sort() as string[]
}
check(
  "the same sites as before, so no host privilege increase",
  JSON.stringify(sites(manifest(EXT))) === JSON.stringify(sites(manifest(OLD))),
  JSON.stringify(sites(manifest(EXT)))
)
await old.ctx.close()

// What "Reload" on chrome://extensions does: until then Chrome keeps running the old worker.
const reload = await open(EXT)
await reload.tab.goto(reload.url("popup.html"))
await reload.tab.evaluate(() => (globalThis as any).chrome.runtime.reload()).catch(() => {})
await new Promise((done) => setTimeout(done, 3000))
await reload.ctx.close()
const now = await open()
check("the same extension, so the same storage", now.id === old.id)
check(
  "the new files are running (background differs from the old one's)",
  hash(`${live}/background.js`) !== hash(`${OLD}/background.js`) &&
    hash(`${live}/background.js`) === hash(`${EXT}/background.js`)
)
await now.tab.goto(now.url("popup.html#/portfolio"))
const to = await version(now.tab)
console.log(`     version ${from} → ${to}`)
const after = await storage(now.tab)
check(
  "every account is as it was: address, name, kind and keys",
  JSON.stringify(after.keyring.accounts) === JSON.stringify(before.keyring.accounts)
)
const changed = Object.keys(before).filter(
  (k) => k !== "keyring" && JSON.stringify(before[k]) !== JSON.stringify(after[k])
)
// what the wallet itself writes while running, never a choice of the person's
const volatile =
  /^(lastActive|lastUnlock|siltMainnet$|siltConnection|balances|tokenRates|query|cache|chaindata|sw-)/i
const lost = changed.filter((k) => !volatile.test(k))
check("every setting is as it was", lost.length === 0, lost.join(", "))
for (const k of Object.keys(before.settings ?? {}))
  if (JSON.stringify(before.settings[k]) !== JSON.stringify(after.settings?.[k]))
    check(`setting ${k} kept`, false)
check(
  "the network choice is kept",
  JSON.stringify(after.siltNetwork) === JSON.stringify(before.siltNetwork)
)

const box = now.tab.locator("input[type=password]")
await box.first().waitFor({ timeout: 30_000 })
check("it is locked after the update", true)
await box.first().fill("not the password")
await box.first().press("Enter")
await now.tab.waitForTimeout(3000)
check("a wrong password doesn't open it", (await box.count()) >= 1)
await box.first().fill(PASSWORD)
await box.first().press("Enter")
await box
  .first()
  .waitFor({ state: "detached", timeout: 30_000 })
  .catch(() => {})
check("the old password opens it", (await box.count()) === 0)
await now.tab.setViewportSize({ width: 1280, height: 900 })
await now.tab.goto(now.url("dashboard.html#/portfolio"))
for (const a of accounts) {
  const seen = await now.tab
    .getByText(a.name)
    .first()
    .waitFor({ timeout: 30_000 })
    .then(
      () => true,
      () => false
    )
  check(`"${a.name}" shows`, seen)
}
const badge = await now.tab
  .getByTestId("network-badge")
  .first()
  .waitFor({ timeout: 30_000 })
  .then(
    () => true,
    () => false
  )
check("still on the testnet (its badge shows)", badge)
await now.tab.waitForTimeout(3000)
if (SHOTS) await now.tab.screenshot({ path: `${SHOTS}/2-updated.png` })
// Silt Console, not allowed: nothing registered, no wallet on its pages; siltapp's site as before
const self = await now.tab.evaluate(async () => {
  const c = (globalThis as any).chrome
  return {
    enabled: (await c.management.getSelf()).enabled,
    scripts: await c.scripting.getRegisteredContentScripts(),
    allowed: await Promise.all(
      ["https://console.siltapp.io/*", "https://console.testnet.siltapp.io/*"].map((o) =>
        c.permissions.contains({ origins: [o] })
      )
    ),
  }
})
check("the wallet is on after the update", self.enabled === true)
check(
  "Console isn't allowed after the update",
  self.allowed.every((a: boolean) => a === false)
)
check(
  "no script is registered for Console",
  self.scripts.length === 0,
  JSON.stringify(self.scripts)
)
const walletOn = async (site: string) => {
  const p = await now.ctx.newPage()
  await p.goto(`${site}/`)
  await p.waitForTimeout(1500)
  const on = await p.evaluate(() => !!(globalThis as any).injectedWeb3?.["silt-wallet"])
  await p.close()
  return on
}
check("control: siltapp's testnet site still gets the wallet", await walletOn(PORTAL))
for (const site of CONSOLES) check(`${site} gets no wallet until allowed`, !(await walletOn(site)))
check("no page errors", !now.errors.length, now.errors.join("; "))
await now.ctx.close()
rmSync(WORK, { recursive: true, force: true })
console.log(failed ? `FAILED ${failed}` : "ALL PASSED")
process.exit(failed ? 1 : 0)
