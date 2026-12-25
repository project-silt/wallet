// The wallet locks itself after the chosen time even when its background worker had gone to sleep
// and the alarm is what wakes it (audit WA-4). Headless Chrome. Nothing may be attached to the worker
// while it waits: an attached debugger keeps it awake, and then the test proves nothing.
//
//   CHROMIUM=… EXT=<unpacked wallet> WORK=<empty folder> [MINUTES=1|5] [SHOTS=dir] node autolock435.ts
import { spawn } from "node:child_process"
import { mkdirSync, rmSync } from "node:fs"
import { chromium, type Page } from "../node_modules/playwright-core/index.mjs"
import { PASSWORD, startNew } from "./wallet.ts"

const { EXT, WORK, CHROMIUM, SHOTS } = process.env
if (!EXT || !WORK || !CHROMIUM) throw new Error("Set EXT, WORK and CHROMIUM")
const MINUTES = Number(process.env.MINUTES ?? 1)
let failed = 0
const check = (what: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`)
  if (!ok) failed++
}
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))
rmSync(WORK, { recursive: true, force: true })
mkdirSync(WORK, { recursive: true })
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const port = 9900 + (process.pid % 90)
const chrome = spawn(
  CHROMIUM,
  [
    `--user-data-dir=${WORK}/profile`,
    `--remote-debugging-port=${port}`,
    `--disable-extensions-except=${EXT}`,
    `--load-extension=${EXT}`,
    "--headless=new",
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ],
  { stdio: "ignore" }
)
const attach = async () => {
  for (let i = 0; i < 40; i++) {
    const b = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => undefined)
    if (b) return b
    await sleep(500)
  }
  throw new Error("Chrome didn't start")
}
let host = ""
/** Read over plain HTTP, which attaches to nothing. */
const targets = async () =>
  ((await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as any[]).filter(
    (t) => host && String(t.url).includes(host)
  )
const isAwake = async () => (await targets()).some((t) => t.type === "service_worker")
const url = (p: string) => `chrome-extension://${host}/${p}`
const asksPassword = async (page: Page) =>
  page
    .getByRole("button", { name: "Unlock", exact: true })
    .waitFor({ timeout: 15_000 })
    .then(
      () => true,
      () => false
    )

try {
  let browser = await attach()
  let ctx = browser.contexts()[0]
  for (let i = 0; i < 30 && !host; i++) {
    for (const w of ctx.serviceWorkers()) {
      const name = await w
        .evaluate(() => (globalThis as any).chrome.runtime.getManifest().name)
        .catch(() => "")
      if (name === "Silt Wallet") host = new URL(w.url()).host
    }
    await sleep(500)
  }
  if (!host) throw new Error("The wallet didn't load")
  const tab = await ctx.newPage()
  await startNew(tab, url)
  await tab.goto(url("dashboard.html#/settings/security-privacy-settings/autolock"))
  await sleep(2500)
  if (SHOTS) await tab.screenshot({ path: `${SHOTS}/autolock-setting.png` })
  await tab
    .getByRole("button", { name: MINUTES === 1 ? "1 minute" : `${MINUTES} minutes`, exact: true })
    .click()
  await sleep(1500)
  const set = await tab.evaluate(async () => {
    const c = (globalThis as any).chrome
    return JSON.stringify([
      (await c.storage.local.get("settings")).settings?.autoLockMinutes,
      (await c.alarms.getAll()).map((a: any) => [a.name, a.scheduledTime - Date.now()]),
      Object.keys(await c.storage.session.get(null)),
    ])
  })
  console.log(`     ${set}`)
  check(`the timer is ${MINUTES} minute(s)`, set.startsWith(`[${MINUTES},`))
  for (const p of ctx.pages()) if (p.url().includes(host)) await p.close()
  await browser.close() // lets go; Chrome goes on
  const start = Date.now()
  let sleptAt = 0
  while (Date.now() - start < MINUTES * 60_000 - 10_000 && !sleptAt) {
    await sleep(5_000)
    if (!(await isAwake())) sleptAt = Date.now() - start
  }
  check("every wallet page is closed", !(await targets()).some((t) => t.type === "page"))
  check("the worker went to sleep (control)", sleptAt > 0, `${Math.round(sleptAt / 1000)} s`)

  while (Date.now() - start < MINUTES * 60_000 + 35_000) await sleep(5_000)
  browser = await attach()
  ctx = browser.contexts()[0]
  const again = await ctx.newPage()
  await again.goto(url("popup.html#/portfolio"))
  check("after the timer the wallet asks for the password", await asksPassword(again))
  const left = await again.evaluate(async () =>
    JSON.stringify(Object.keys(await (globalThis as any).chrome.storage.session.get(null)))
  )
  check("and the browser's session holds no password", !left.includes("password"), left)
  if (SHOTS) await again.screenshot({ path: `${SHOTS}/autolock-locked.png` })
  await again.locator("input[type=password]").fill(PASSWORD)
  await again.getByRole("button", { name: "Unlock", exact: true }).click()
  await sleep(4000)
  check("the password opens it", !(await again.locator("input[type=password]").count()))
} catch (e) {
  check("it ran to the end", false, String(e))
} finally {
  chrome.kill("SIGKILL")
}
process.exit(failed ? 1 : 0)
