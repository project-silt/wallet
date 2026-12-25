// "Seeing 0 SILT? If you mined SILT, …", in the real wallet: one line for
// someone who imported words and sees nothing. Never for a new wallet, before the chain answered,
// without a connection, or beside SILT; and the other account of the words is never asked about.
//
//   EXT=<unpacked wallet> SHOTS=<folder> CHROMIUM=… FUNDED=<phrase file of a testnet account with SILT> node hint436.ts
import { readFileSync } from "node:fs"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { Keypair } from "./devtx.ts"
import { openWallet, startImport, startNew } from "./wallet.ts"

const HINT =
  "Seeing 0 SILT? If you mined SILT, it's in your mining account. Add your mining account."
const LINK = "Add your mining account"
const TESTNET = "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534"
const WORDS: string = Keypair.generateMnemonic(24)
const FUNDED = readFileSync(process.env.FUNDED!, "utf8").trim()
const hint = (page: Page) => page.getByTestId("imported-empty")
let failed = 0

// ---- a new wallet, which is empty too ----
{
  const { tab, url, shot, check, finish } = await openWallet("hint-new")
  await startNew(tab, url)
  await tab.goto(url("popup.html#/portfolio"))
  await tab.getByText("My account").first().waitFor({ timeout: 30_000 })
  await tab.waitForTimeout(15_000)
  check("a new wallet: no line in the popup", (await hint(tab).count()) === 0)
  await shot(tab, "1-new-popup")
  await tab.goto(url("dashboard.html#/portfolio"))
  await tab.waitForTimeout(12_000)
  check("a new wallet: no line in the tab", (await hint(tab).count()) === 0)
  failed += await finish()
}

const { ctx, tab, url, shot, check, finish } = await openWallet("hint")
await startImport(tab, url)
const page = await ctx.newPage()
/** every message any page of the wallet sends to a server */
const sent: string[] = []
const listen = (p: Page) => {
  p.on("websocket", (ws) =>
    ws.on("framesent", ({ payload }) => sent.push(payload.toString().toLowerCase()))
  )
  p.on("request", (r) => {
    if (!r.url().startsWith("chrome-extension")) sent.push(`${r.url()} ${r.postData() ?? ""}`)
  })
}
for (const p of ctx.pages()) listen(p)
ctx.on("page", listen)
await page.setViewportSize({ width: 1280, height: 900 })
const set = (values: Record<string, unknown>) =>
  page.evaluate((v) => (globalThis as any).chrome.storage.local.set(v), values)
const fill = async (way: string, name: string, words: string) => {
  await page.goto(url("dashboard.html#/accounts/add"))
  await page.goto(url(`dashboard.html#/accounts/add/${way}`))
  await page.getByPlaceholder("Choose a name").fill(name)
  await page.getByPlaceholder("Enter your 24 recovery words").fill(words)
  await page.getByTestId("phrase-account").waitFor()
  return (await page.getByTestId("phrase-account").innerText()).split("\n")[0]
}
const add = async () => {
  await page.getByTestId("account-add-mnemonic-import-button").click()
  await page.getByText("Account imported").waitFor({ timeout: 30_000 })
}
const network = (endpoint: string) =>
  set({
    siltNetwork: {
      id: "custom",
      name: "Testnet, by hand",
      endpoint,
      genesis: TESTNET,
      explorer: "",
    },
  })

// ---- imported without a connection: the balance isn't known ----
await page.goto(url("dashboard.html#/accounts/add"))
await network("ws://127.0.0.1:9")
const usual = await fill("mnemonic", "Usual", WORDS)
await add()
await page.waitForTimeout(15_000)
check("no connection: no line", (await hint(page).count()) === 0)
await shot(page, "2-no-connection")

// ---- the chain says 0 ----
await network("wss://testnet-rpc.siltnetwork.org")
await page.goto(url("dashboard.html#/portfolio"))
await page.reload()
check("before the chain answered: no line", (await hint(page).count()) === 0)
await hint(page).waitFor({ timeout: 30_000 })
check("the tab: the line", (await hint(page).innerText()).trim() === HINT)
check("…once", (await hint(page).count()) === 1)
await shot(page, "3-tab")

await tab.goto(url("popup.html#/portfolio"))
await hint(tab).waitFor({ timeout: 30_000 })
const fits = async (p: Page) =>
  p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
check("the popup: the line, and it fits", await fits(tab))
await shot(tab, "4-popup")
await tab.getByText("Usual", { exact: true }).first().click()
await tab.waitForURL(/account=/)
await hint(tab).waitFor({ timeout: 30_000 })
check("the popup's account page: the line, and it fits", await fits(tab))
await shot(tab, "5-popup-account")

// ---- the connection is lost again ----
await network("ws://127.0.0.1:9")
await page.waitForTimeout(5000)
check("connection lost: the line is gone", (await hint(page).count()) === 0)
await network("wss://testnet-rpc.siltnetwork.org")
await hint(page).waitFor({ timeout: 60_000 })

// ---- it leads to the miners' form, empty ----
await hint(page).getByRole("button", { name: LINK }).click()
await page.getByText("Add your mining account").waitFor()
const field = page.getByPlaceholder("Enter your 24 recovery words")
check("it opens the miners' form, with no words in it", (await field.inputValue()) === "")
await page.goto(url("dashboard.html#/portfolio"))
await hint(page).waitFor({ timeout: 30_000 })
await hint(tab).getByRole("button", { name: LINK }).click()
// in whichever of the wallet's tabs it finds first
const opened = () =>
  ctx.pages().filter((p) => /dashboard\.html#\/accounts\/add\/mined/.test(p.url()))
for (let i = 0; i < 30 && !opened().length; i++) await tab.waitForTimeout(1000)
check("from the popup: a wallet tab opens it", opened().length === 1)

// ---- beside an account that holds SILT ----
const funded = await fill("mnemonic", "Funded", FUNDED)
await add()
await page.goto(url("dashboard.html#/portfolio"))
await page.reload()
await page.waitForTimeout(15_000)
check("all accounts, one with SILT: no line", (await hint(page).count()) === 0)
await shot(page, "6-funded-all")
await page.goto(url(`dashboard.html#/portfolio/tokens?account=${funded}`))
await page.waitForTimeout(8000)
check("the account with SILT: no line", (await hint(page).count()) === 0)
await page.goto(url(`dashboard.html#/portfolio/tokens?account=${usual}`))
await hint(page).waitFor({ timeout: 30_000 })
check("the empty one: the line", true)

// ---- up to here nobody was asked about the words' other account ----
const asked = sent.length
const mined = await fill("mined", "Mined", WORDS)
const idOf = (address: string) =>
  page.evaluate((a) => {
    const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
    let n = 0n
    for (const c of a) n = n * 58n + BigInt(A.indexOf(c))
    return n.toString(16).padStart(70, "0").slice(2, 66)
  }, address)
const says = (list: string[], address: string, id: string) =>
  list.some((m) => m.includes(id) || m.includes(address.toLowerCase()) || m.includes(address))
const [usualId, minedId] = [await idOf(usual), await idOf(mined)]
check(
  `the usual account was asked about (${asked} messages)`,
  says(sent.slice(0, asked), usual, usualId)
)
check("the other account of the words wasn't", !says(sent.slice(0, asked), mined, minedId))
await page.waitForTimeout(5000)
check("…until its own form held the words", says(sent.slice(asked), mined, minedId))

// ---- closed for good ----
await page.goto(url(`dashboard.html#/portfolio/tokens?account=${usual}`))
await hint(page).waitFor({ timeout: 30_000 })
await hint(page).getByRole("button", { name: "Close" }).click()
await page.waitForTimeout(1000)
check("closed", (await hint(page).count()) === 0)
await page.reload()
await page.waitForTimeout(12_000)
check("closed: it stays away", (await hint(page).count()) === 0)

// ---- the miners' account is in the wallet ----
const second = await fill("mnemonic", "Second", Keypair.generateMnemonic(24))
await add()
await page.goto(url(`dashboard.html#/portfolio/tokens?account=${second}`))
await hint(page).waitFor({ timeout: 30_000 })
await fill("mined", "Mined", WORDS)
await add()
await page.goto(url(`dashboard.html#/portfolio/tokens?account=${second}`))
await page.waitForTimeout(12_000)
check("the mining account is there: no line", (await hint(page).count()) === 0)
await page.goto(url(`dashboard.html#/portfolio/tokens?account=${mined}`))
await page.waitForTimeout(8000)
check("…nor on that account", (await hint(page).count()) === 0)
failed += await finish()
process.exit(failed ? 1 : 0)
