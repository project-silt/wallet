// Silt Wallet 3.7.9 updated in place (audit WA-3): the new files go into the old folder and the
// extension starts again with the same storage. The old account must sign, export and be seen by
// sites, and its stored record must stay as 3.7.9 wrote it.
//
//   OLD=<unpacked 3.7.9> EXT=<unpacked new wallet> WORK=<empty folder> CHROMIUM=… node update37.ts
//   FIXTURE=<file>: also write what 3.7.9 stored, for the unit test (throwaway words only)
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { chromium, type Page } from "../node_modules/playwright-core/index.mjs"

const { OLD, EXT, WORK, FIXTURE, SHOTS } = process.env
if (!OLD || !WORK) throw new Error("Set OLD and WORK")
const PASSWORD = "test-wallet-password"
const FILE_PASSWORD = "another-test-password"
// words everyone knows; nothing is ever held on them
const WORDS = `${"abandon ".repeat(23)}art`
const ADDRESS = "5EnNPLBmZ5sYXhMT6fiVYFJKGacCqya7TU2ivEPpVa4SUQVF"
const live = `${WORK}/extension`
const profile = `${WORK}/profile`
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

let failed = 0
const check = (what: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`)
  if (!ok) failed++
}

async function open(files: string) {
  rmSync(live, { recursive: true, force: true })
  cpSync(files, live, { recursive: true })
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
  const go = (p: string) => tab.goto(`chrome-extension://${id}/${p}`)
  return { ctx, tab, id, go }
}
const stored = (tab: Page) =>
  tab.evaluate(async () => {
    const all = await (globalThis as any).chrome.storage.local.get(["keyring", "password"])
    return JSON.parse(JSON.stringify(all))
  })
const shot = (tab: Page, name: string) => SHOTS && tab.screenshot({ path: `${SHOTS}/${name}.png` })

rmSync(WORK, { recursive: true, force: true })
mkdirSync(WORK, { recursive: true })

const old = await open(OLD)
await old.go("onboarding.html")
await old.tab.getByRole("button", { name: "Get Started" }).click()
await old.tab.getByPlaceholder("Enter password").fill(PASSWORD)
await old.tab.getByPlaceholder("Confirm password").fill(PASSWORD)
await old.tab.getByRole("button", { name: "Continue" }).click()
await old.tab.getByRole("button", { name: "Restore a recovery phrase" }).click()
await old.tab.locator("input[type=text]").fill("From 3.7.9")
await old.tab.locator("textarea").fill(WORDS)
await old.tab.getByRole("button", { name: "Restore account" }).click()
for (let i = 0; i < 60 && !(await stored(old.tab)).keyring?.accounts?.length; i++)
  await old.tab.waitForTimeout(500)
const before = await stored(old.tab)
const record = before.keyring.accounts[0]
check("3.7.9 made the account", record.address === ADDRESS, record.address)
check("with its own name for the key", record.curve === "silt-ml-dsa-65", record.curve)
await old.ctx.close()
if (FIXTURE) writeFileSync(FIXTURE, `${JSON.stringify(before, null, 2)}\n`)
if (!EXT) process.exit(failed ? 1 : 0)

// What "Reload" on chrome://extensions does: until then Chrome keeps running the old worker.
const reload = await open(EXT)
await reload.go("popup.html")
await reload.tab.evaluate(() => (globalThis as any).chrome.runtime.reload()).catch(() => {})
await new Promise((done) => setTimeout(done, 3000))
await reload.ctx.close()
const now = await open(EXT)
check("the same extension, so the same storage", now.id === old.id)
const { version } = JSON.parse(readFileSync(`${live}/manifest.json`, "utf8"))
console.log(`     updated to ${version}`)
await now.go("popup.html")
await now.tab.getByPlaceholder("Enter password").fill(PASSWORD)
await now.tab.getByRole("button", { name: "Unlock" }).click()
await now.tab.getByPlaceholder("Enter password").waitFor({ state: "detached", timeout: 30_000 })
await now.go("dashboard.html#/settings/accounts")
await now.tab.getByText("From 3.7.9").first().waitFor({ timeout: 30_000 })
await shot(now.tab, "accounts")

// through the same messages the screens use
const ask = (type: string, request: unknown) =>
  now.tab.evaluate(
    ([type, request]) =>
      new Promise<any>((resolve) => {
        const c = (globalThis as any).chrome
        const port = c.runtime.connect({ name: "silt-wallet-extension" })
        const id = crypto.randomUUID()
        port.onMessage.addListener((m: any) => {
          if (m.id !== id) return
          port.disconnect()
          resolve(m.error ? { error: m.error } : { response: m.response })
        })
        port.postMessage({ id, message: type, request })
      }),
    [type, request] as const
  )
const signed = await ask("pri(accounts.silt.sign)", {
  address: ADDRESS,
  payload: "0x00",
  summary: "",
})
check(
  "it signs, as an earlier account",
  signed.response?.curve === "silt-legacy-mldsa65",
  signed.error
)
const saved = await ask("pri(accounts.silt.exportLegacy)", {
  address: ADDRESS,
  password: PASSWORD,
  backupPassword: FILE_PASSWORD,
})
check("it can be saved to a backup file", saved.response?.address === ADDRESS, saved.error)
const again = await ask("pri(accounts.silt.preview)", {
  source: "legacy-backup",
  vault: saved.response,
  backupPassword: FILE_PASSWORD,
  curve: "silt-legacy-mldsa65",
  name: "",
})
check("and that file opens to the same address", again.response?.address === ADDRESS, again.error)
await ask("pri(accounts.rename)", { address: ADDRESS, name: "Renamed" })
const after = (await stored(now.tab)).keyring.accounts[0]
check("a later change was saved", after.name === "Renamed", after.name)
check(
  "the stored record is otherwise as 3.7.9 wrote it",
  JSON.stringify({ ...after, name: record.name }) === JSON.stringify(record)
)
await now.ctx.close()
rmSync(WORK, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
