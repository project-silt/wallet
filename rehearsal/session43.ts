// Whether the browser writes typed recovery words to its session files (audit WA-5): it keeps
// what a form holds, to restore the tab. Headless Chrome with session restore on, a throwaway
// profile and words nobody uses. The same words in a plain textarea are the control: without
// finding those, the test proves nothing.
//
//   EXT=<unpacked wallet> WORK=<empty folder> CHROMIUM=… node session43.ts
import { spawn } from "node:child_process"
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { chromium } from "../node_modules/playwright-core/index.mjs"

const { EXT, WORK, CHROMIUM } = process.env
if (!EXT || !WORK || !CHROMIUM) throw new Error("Set EXT, WORK and CHROMIUM")
// valid words, made here and used for nothing
const WORDS = `${"legal winner thank year wave sausage worth useful ".repeat(2)}legal winner thank year wave sausage worth title`
/** typed as the password of a backup file, and of the wallet itself */
const FILE_PASSWORD = "cobalt-teapot-password-of-a-file"
/** has the form of a backup file; nothing is in it */
const BACKUP = {
  type: "silt-wallet",
  version: 1,
  account: "00".repeat(32),
  address: "5C4hrfjw9DjXZTzV3MwzrrAr9P1MJhSrvWGWqi1eSuyUpnhM",
  kdf: { name: "PBKDF2-SHA256", iterations: 600_000, salt: Buffer.alloc(16).toString("base64") },
  cipher: {
    name: "AES-256-GCM",
    iv: Buffer.alloc(12).toString("base64"),
    data: Buffer.alloc(48).toString("base64"),
  },
}
const CONTROL = "marmalade control sentence that a plain text box holds"
const profile = `${WORK}/profile`
let failed = 0
const check = (what: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`)
  if (!ok) failed++
}
rmSync(WORK, { recursive: true, force: true })
mkdirSync(`${profile}/Default`, { recursive: true })
// "Continue where you left off"; STARTUP=5 is Chrome's default, a new tab
writeFileSync(
  `${profile}/Default/Preferences`,
  JSON.stringify({ session: { restore_on_startup: Number(process.env.STARTUP ?? 1) } })
)

const page = `<form autocomplete="AUTO"><textarea id=t rows=5></textarea></form>`
const server = createServer((req, res) => {
  res.setHeader("content-type", "text/html")
  res.end(page.replace("AUTO", req.url === "/off" ? "off" : "on"))
}).listen(0, "127.0.0.1")
await new Promise((done) => server.once("listening", done))
const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`

// not through Playwright's launcher: its pages live in a context that keeps no session files
const port = 9300 + (process.pid % 500)
const chrome = spawn(
  CHROMIUM,
  [
    `--user-data-dir=${profile}`,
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
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? files(`${dir}/${f.name}`) : [`${dir}/${f.name}`]
  )
/** Files that hold the text, in one of the encodings Chrome uses. */
const holding = (text: string) =>
  files(profile).filter((f) => {
    try {
      if (!statSync(f).isFile() || statSync(f).size > 50_000_000) return false
      const data = readFileSync(f)
      return data.includes(Buffer.from(text)) || data.includes(Buffer.from(text, "utf16le"))
    } catch {
      return false // a link or a file that just went away
    }
  })
try {
  let browser: Awaited<ReturnType<typeof chromium.connectOverCDP>> | undefined
  for (let i = 0; i < 40 && !browser; i++) {
    await new Promise((done) => setTimeout(done, 500))
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => undefined)
  }
  if (!browser) throw new Error("Chrome didn't start")
  const ctx = browser.contexts()[0]
  // Chrome has workers of its own
  let host = ""
  for (let i = 0; i < 30 && !host; i++) {
    for (const w of ctx.serviceWorkers()) {
      const name = await w
        .evaluate(() => (globalThis as any).chrome.runtime.getManifest().name)
        .catch(() => "")
      if (name === "Silt Wallet") host = new URL(w.url()).host
    }
    await new Promise((done) => setTimeout(done, 500))
  }
  if (!host) throw new Error("The wallet didn't load")
  const url = (p: string) => `chrome-extension://${host}/${p}`

  const plain = await ctx.newPage()
  await plain.goto(`${origin}/on`)
  await plain.locator("#t").pressSequentially(CONTROL)
  const off = await ctx.newPage()
  await off.goto(`${origin}/off`)
  await off.locator("#t").pressSequentially(`${CONTROL} off`)

  const tab = await ctx.newPage()
  const { PASSWORD, startImport } = await import("./wallet.ts")
  await startImport(tab, url)
  const add = await ctx.newPage()
  await add.goto(url("dashboard.html#/accounts/add/mnemonic"))
  await add.getByPlaceholder("Choose a name").fill("Session test name")
  await add.getByPlaceholder("Enter your 24 recovery words").fill(WORDS)
  check(
    "the words are on the form, and valid",
    await add
      .getByTestId("phrase-account")
      .waitFor()
      .then(
        () => true,
        () => false
      )
  )
  // a backup file made on the spot, opened with a password that is wrong: the form stays as it is
  const backup = await ctx.newPage()
  await backup.goto(url("dashboard.html#/accounts/add/json"))
  await backup.locator("input[type=file]").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(BACKUP)),
  })
  await backup.locator("input[type=password]").first().fill(FILE_PASSWORD)
  check(
    "the backup file's password is on its form",
    (await backup.locator("input[type=password]").first().inputValue()) === FILE_PASSWORD
  )
  for (const when of ["while the forms are open", "after a finished import", "after a crash"]) {
    if (when === "after a finished import") {
      await add.getByTestId("account-add-mnemonic-import-button").click()
      await add.getByText("Account imported").waitFor({ timeout: 30_000 })
    }
    if (when === "after a crash") {
      chrome.kill("SIGKILL")
      await new Promise((done) => setTimeout(done, 2000))
    }
    // Chrome saves a tab's state a few seconds after a change, and when it is left
    else await new Promise((done) => setTimeout(done, 40_000))
    const control = holding(CONTROL).filter((f) => !f.includes("Cache"))
    check(
      `${when}: Chrome saved a plain text box (control)`,
      control.length > 0,
      control.map((f) => f.slice(profile.length)).join(", ")
    )
    console.log(
      `     a form with autocomplete off: ${holding(`${CONTROL} off`).length ? "saved" : "not saved"}`
    )
    const words = holding(WORDS.slice(0, 40))
    check(
      `${when}: the recovery words are in no file of the profile`,
      words.length === 0,
      words.map((f) => f.slice(profile.length)).join(", ")
    )
    for (const [what, text] of [
      ["the backup file's password", FILE_PASSWORD],
      ["the wallet's password", PASSWORD],
    ] as const) {
      const found = holding(text)
      check(
        `${when}: ${what} is in no file of the profile`,
        found.length === 0,
        found.map((f) => f.slice(profile.length)).join(", ")
      )
    }
  }
} finally {
  chrome.kill("SIGKILL")
  server.close()
}
process.exit(failed ? 1 : 0)
