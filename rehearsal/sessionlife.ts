// How long typed recovery words stay in Chrome's files after a finished import and a normal quit
// (audit WA-5, W7 Dec 13), and whether the typed word check after making an account is saved too.
// For the released 4.0.3: its screens.
//
//   EXT=<unpacked 4.0.3> WORK=<empty folder> CHROMIUM=… [STARTUP=5] node sessionlife.ts
import { spawn } from "node:child_process"
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { chromium, type Page } from "../node_modules/playwright-core/index.mjs"

const { EXT, WORK, CHROMIUM } = process.env
const STARTUP = Number(process.env.STARTUP ?? 5)
if (!EXT || !WORK || !CHROMIUM) throw new Error("Set EXT, WORK and CHROMIUM")
const WORDS = `${"legal winner thank year wave sausage worth useful ".repeat(2)}legal winner thank year wave sausage worth title`
const MARK = "zqxtypedwordcheck"
const CONTROL = "marmalade control sentence that a plain text box holds"
const PASSWORD = "zqxwalletpassword1"
const profile = `${WORK}/profile`
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

const server = createServer((_, res) => {
  res.setHeader("content-type", "text/html")
  res.end("<form><textarea rows=5></textarea></form>")
}).listen(0, "127.0.0.1")
await new Promise((done) => server.once("listening", done))
const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? files(`${dir}/${f.name}`) : [`${dir}/${f.name}`]
  )
const holding = (text: string) =>
  files(profile)
    .filter((f) => {
      try {
        if (!statSync(f).isFile() || statSync(f).size > 50_000_000) return false
        const data = readFileSync(f)
        return data.includes(Buffer.from(text)) || data.includes(Buffer.from(text, "utf16le"))
      } catch {
        return false
      }
    })
    .map((f) => f.slice(profile.length))
const report = (when: string, what: Record<string, string>) => {
  for (const [name, text] of Object.entries(what)) {
    const found = holding(text)
    console.log(
      `     ${when}: ${name}: ${found.length ? `ON DISK in ${found.join(", ")}` : "not found"}`
    )
  }
}

async function start(withWallet: boolean) {
  const port = 9300 + Math.floor(Math.random() * 600)
  const chrome = spawn(
    CHROMIUM as string,
    [
      `--user-data-dir=${profile}`,
      `--remote-debugging-port=${port}`,
      ...(withWallet ? [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] : []),
      "--headless=new",
      "--no-first-run",
      "--no-default-browser-check",
    ],
    { stdio: "ignore" }
  )
  const exited = new Promise((done) => chrome.once("exit", done))
  let browser: Awaited<ReturnType<typeof chromium.connectOverCDP>> | undefined
  for (let i = 0; i < 40 && !browser; i++) {
    await wait(500)
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => undefined)
  }
  if (!browser) throw new Error("Chrome didn't start")
  const b = browser
  /** as a person quits it, not a kill */
  const quit = async () => {
    const cdp = await b.newBrowserCDPSession()
    await cdp.send("Browser.close").catch(() => {})
    const left = await Promise.race([exited.then(() => false), wait(20_000).then(() => true)])
    if (left) throw new Error("Chrome didn't quit by itself")
  }
  return { ctx: b.contexts()[0], quit, chrome }
}

const fresh = () => {
  rmSync(WORK, { recursive: true, force: true })
  mkdirSync(`${profile}/Default`, { recursive: true })
  writeFileSync(
    `${profile}/Default/Preferences`,
    JSON.stringify({ session: { restore_on_startup: STARTUP } })
  )
}
const walletUrl = async (ctx: Awaited<ReturnType<typeof start>>["ctx"]) => {
  for (let i = 0; i < 40; i++) {
    for (const w of ctx.serviceWorkers()) {
      const name = await w
        .evaluate(() => (globalThis as any).chrome.runtime.getManifest().name)
        .catch(() => "")
      if (name === "Silt Wallet")
        return `chrome-extension://${new URL(w.url()).host}/onboarding.html`
    }
    await wait(500)
  }
  throw new Error("The wallet didn't load")
}
const password = async (page: Page) => {
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await page.getByLabel("Confirm password").fill(PASSWORD)
  await page.getByRole("button", { name: "Continue" }).click()
}

console.log(
  `== startup setting ${STARTUP} (5: new tab, Chrome's default; 1: continue where you left off)`
)

console.log("-- a new account, up to its word check")
fresh()
{
  const { ctx, quit } = await start(true)
  const page = await ctx.newPage()
  await page.goto(await walletUrl(ctx))
  await page.getByRole("button", { name: "Create a new account" }).click()
  await password(page)
  await page.getByRole("button", { name: "I wrote them down" }).click()
  const inputs = page.locator("input")
  if ((await inputs.count()) !== 3) throw new Error("Not the word check")
  for (let i = 0; i < 3; i++) await inputs.nth(i).fill(`${MARK}${i}`)
  await wait(30_000)
  report("while open", { "the typed check words": MARK, "the wallet password": PASSWORD })
  await quit()
  report("after quitting", { "the typed check words": MARK, "the wallet password": PASSWORD })
}

for (const removed of [false, true]) {
  console.log(`-- an import, finished${removed ? ", then the extension taken away" : ""}`)
  fresh()
  const what = { "the recovery words": WORDS.slice(0, 40), "a plain text box (control)": CONTROL }
  {
    const { ctx, quit } = await start(true)
    const plain = await ctx.newPage()
    await plain.goto(origin)
    await plain.locator("textarea").pressSequentially(CONTROL)
    const page = await ctx.newPage()
    await page.goto(await walletUrl(ctx))
    await page.getByRole("button", { name: "I have Silt Wallet 3 or a Silt v1 account" }).click()
    await password(page)
    await page.locator("textarea").fill(WORDS)
    // a person takes a while to read what it says
    await wait(Number(process.env.PAUSE ?? 15_000))
    await page.getByRole("button", { name: "Check", exact: true }).click()
    await page.getByRole("button", { name: "Import this account" }).click()
    await page.getByText("Your wallet is ready.").waitFor()
    await wait(15_000)
    report("after the import", what)
    await quit()
    report("after quitting Chrome", what)
  }
  for (let i = 1; i <= 3; i++) {
    const { ctx, quit } = await start(!removed)
    const page = await ctx.newPage()
    await page.goto("data:text/html,<p>another page</p>")
    await wait(12_000)
    await quit()
    report(`after restart ${i}`, what)
  }
}
server.close()
