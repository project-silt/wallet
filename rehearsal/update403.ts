// The store's 4.0.3 updated in place to a new package (asked for by W7 before publishing): the new
// files go into the old folder and Chrome starts again with the same profile. The account must still
// be there, the old password must open it, it must sign, and Chrome must have nothing new to ask.
//
// Chrome never asks for permissions when an unpacked folder changes, so no prompt here proves
// nothing. What decides it in the store is whether the new manifest warns of more than the old one:
// Chrome itself is asked for the warnings of both.
//
// HOW=import: the account is imported in 4.0.3 from recovery words, instead of made there.
//
//   OLD=<unpacked 4.0.3> EXT=<unpacked new wallet> WORK=<empty folder> CHROMIUM=… [HOW=import] [SHOTS=dir] node update403.ts
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs"
import { chromium, type Page } from "../node_modules/playwright-core/index.mjs"
import { PASSWORD } from "./wallet.ts"

const { OLD, EXT, WORK, SHOTS } = process.env
if (!OLD || !EXT || !WORK) throw new Error("Set OLD, EXT and WORK")
const live = `${WORK}/extension`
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
  let [sw] = ctx.serviceWorkers()
  sw ??= await ctx.waitForEvent("serviceworker")
  const id = new URL(sw.url()).host
  const tab = await ctx.newPage()
  await tab.setViewportSize({ width: 1280, height: 900 })
  const errors: string[] = []
  tab.on("pageerror", (e) => errors.push(e.message))
  return { ctx, tab, id, errors, url: (p: string) => `chrome-extension://${id}/${p}` }
}
const keyring = (tab: Page) =>
  tab.evaluate(async () =>
    JSON.parse(
      JSON.stringify((await (globalThis as any).chrome.storage.local.get("keyring")).keyring)
    )
  )
/** The first run as 4.0.3 has it. */
const firstAccount = async (page: Page) => {
  const isImport = process.env.HOW === "import"
  const start = isImport ? "I have Silt Wallet 3 or a Silt v1 account" : "Create a new account"
  await page.getByRole("button", { name: start }).click()
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await page.getByLabel("Confirm password").fill(PASSWORD)
  await page.getByRole("button", { name: "Continue" }).click()
  if (isImport) {
    // words everyone knows; nothing is ever held on them
    await page.locator("textarea").fill(`${"abandon ".repeat(23)}art`)
    await page.getByRole("button", { name: "Check", exact: true }).click()
    await page.getByRole("button", { name: "Import this account" }).click()
  } else {
    await page.getByRole("button", { name: "I wrote them down" }).waitFor()
    const words = (await page.locator("[data-testid=phrase] li").allInnerTexts()).map((t) =>
      t.replace(/^\d+\.?\s*/, "").trim()
    )
    if (words.length !== 24) throw new Error(`${words.length} words on the page`)
    await page.getByRole("button", { name: "I wrote them down" }).click()
    for (const label of await page
      .locator("label")
      .filter({ hasText: /Word \d+/ })
      .allInnerTexts()) {
      const n = Number(label.match(/Word (\d+)/)?.[1])
      await page.getByLabel(`Word ${n}`, { exact: true }).fill(words[n - 1])
    }
    await page.getByRole("button", { name: "Continue" }).click()
    await page.getByRole("button", { name: "Create account" }).click()
  }
  await page.getByText("Your wallet is ready").first().waitFor()
}
const manifest = (dir: string) => readFileSync(`${dir}/manifest.json`, "utf8")
const version = (tab: Page) =>
  tab.evaluate(() => (globalThis as any).chrome.runtime.getManifest().version)

rmSync(WORK, { recursive: true, force: true })
mkdirSync(WORK, { recursive: true })
const old = await open(OLD)
try {
  await old.tab.goto(old.url("onboarding.html"))
  await firstAccount(old.tab)
} catch (e) {
  if (SHOTS) await old.tab.screenshot({ path: `${SHOTS}/old-stopped.png` })
  throw e
}
const from = await version(old.tab)
const before = await keyring(old.tab)
check("the store version made an account", before.accounts.length === 1, from)
const { address, name, curve } = before.accounts[0]
const warnings = (json: string) =>
  old.tab.evaluate(
    (json) =>
      new Promise<string[]>((done) =>
        (globalThis as any).chrome.management.getPermissionWarningsByManifest(json, done)
      ),
    json
  )
const [was, is] = [await warnings(manifest(OLD)), await warnings(manifest(EXT))]
console.log(`     Chrome warns of, before: ${JSON.stringify(was)}`)
console.log(`     Chrome warns of, after:  ${JSON.stringify(is)}`)
check("Chrome's own warnings can be read (control)", was.length > 0)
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
// 4.5.0 adds activeTab, which Chrome shows no warning for and which adds no site (W7); nothing
// else may be new
check(
  "every permission and site of the new manifest was in the old one, but activeTab (4.5.0)",
  asks(manifest(EXT)).every((p) => p === "activeTab" || asks(manifest(OLD)).includes(p))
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
await now.tab.goto(now.url("popup.html#/portfolio"))
const to = await version(now.tab)
check(`updated from ${from} to ${to}`, to !== from)
check(
  "the stored account is as it was",
  JSON.stringify((await keyring(now.tab)).accounts) === JSON.stringify(before.accounts)
)
const box = now.tab.locator("input[type=password]")
await box.waitFor()
check("it is locked after the update", true)
await box.fill("not the password")
await box.press("Enter")
await now.tab.waitForTimeout(3000)
check("a wrong password doesn't open it", (await box.count()) === 1)
await box.fill(PASSWORD)
await box.press("Enter")
await now.tab.getByText(name).first().waitFor({ timeout: 30_000 })
check("the old password opens it, and the account is there", true)
if (SHOTS) await now.tab.screenshot({ path: `${SHOTS}/updated.png` })
const signed = await now.tab.evaluate(
  (address) =>
    new Promise<any>((resolve) => {
      const port = (globalThis as any).chrome.runtime.connect({ name: "silt-wallet-extension" })
      port.onMessage.addListener((m: any) => {
        if (m.id === "1") resolve(m)
      })
      port.postMessage({
        id: "1",
        message: "pri(accounts.silt.sign)",
        request: { address, payload: "0x00", summary: "" },
      })
    }),
  address
)
check("it signs", signed.response?.curve === curve, signed.error ?? curve)
check("no page errors", !now.errors.length, now.errors.join("; "))
await now.ctx.close()
rmSync(WORK, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
