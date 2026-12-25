// A mining account that mainnet didn't carry over (audit WA-1), in the real wallet:
// it says so on import, can't be copied or shown as a QR code to receive on, and stands in red on
// the portfolio. And the usual import never offers it. Testnet's chain stands in for mainnet: the
// wallet is told that its genesis hash is mainnet's.
//
//   EXT=<unpacked wallet> SHOTS=<folder> CHROMIUM=… node earlier43.ts
import { openWallet, startImport } from "./wallet.ts"

const { ctx, tab, url, shot, check, finish } = await openWallet("earlier")
const TESTNET = "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534"
// words nobody uses, so no chain knows their accounts
const WORDS = `${"legal winner thank year wave sausage worth useful ".repeat(2)}legal winner thank year wave sausage worth title`
await ctx.grantPermissions(["clipboard-read", "clipboard-write"])
await startImport(tab, url)
const page = await ctx.newPage()
await page.setViewportSize({ width: 1280, height: 900 })
const clip = () => page.evaluate(() => navigator.clipboard.readText())
const set = (values: Record<string, unknown>) =>
  page.evaluate((v) => (globalThis as any).chrome.storage.local.set(v), values)
const words = async (way: string, name: string) => {
  await page.goto(url("dashboard.html#/accounts/add"))
  await page.goto(url(`dashboard.html#/accounts/add/${way}`))
  await page.getByPlaceholder("Choose a name").fill(name)
  await page.getByPlaceholder("Enter your 24 recovery words").fill(WORDS)
  await page.getByTestId("phrase-account").waitFor()
}
const add = page.getByTestId("account-add-mnemonic-import-button")
const OLD = /Silt Wallet \d|3\.x|siltcli|\bv1\b|\bv2\b|December 2026|earlier account/i
const clean = async (what: string) =>
  check(`${what}: names no old product`, !OLD.test(await page.innerText("body")))

// ---- the usual way ----
await page.goto(url("dashboard.html#/accounts/add?methodType=import"))
await page.waitForTimeout(1500)
await clean("the import menu")
await shot(page, "1-import-menu")
await words("mnemonic", "Usual")
await page.getByText(/Not used on/).waitFor({ timeout: 30_000 })
const usual = await page.getByTestId("phrase-account").innerText()
check(
  "one account, and nothing to choose",
  (await page.getByTestId("phrase-account").getByRole("button").count()) === 0
)
check("its import is open", await add.isEnabled())
await clean("the words form")
await shot(page, "2-usual-import")

// ---- on the testnet: said for that network only ----
await page.getByText("Have SILT from mining?").click()
await page.getByText("Add your mining account").waitFor()
check(
  "the typed words aren't carried along",
  (await page.getByPlaceholder("Enter your 24 recovery words").inputValue()) === ""
)
await words("mined", "Mined")
await page.getByTestId("earlier-elsewhere").waitFor({ timeout: 30_000 })
const mined = await page.getByTestId("phrase-account").innerText()
check("another account than the usual one", mined.split("\n")[0] !== usual.split("\n")[0])
check("…and mainnet can't be checked yet", /can't be checked yet/.test(mined))
await clean("the miners' form")
await shot(page, "3-mined-testnet")

// ---- on mainnet, which didn't carry it over ----
await set({
  siltMainnet: { genesis: TESTNET, sequence: 1, at: Date.now(), noticed: true },
  siltNetwork: {
    id: "custom",
    name: "Silt mainnet (stand-in)",
    endpoint: "wss://testnet-rpc.siltnetwork.org",
    genesis: TESTNET,
    explorer: "",
  },
})
await page.reload()
await words("mined", "Mined")
await page.getByTestId("earlier-lost").waitFor({ timeout: 30_000 })
check("mainnet: the import says it can't be used", true)
await shot(page, "4-mined-lost")
check("…and it can still be imported, to keep its key", await add.isEnabled())
await add.click()
await page.getByText("Account imported").waitFor({ timeout: 30_000 })
await page.getByTestId("lost-accounts").waitFor({ timeout: 30_000 })
check(
  "the portfolio says so in red, by name",
  (await page.getByTestId("lost-accounts").innerText()).includes("Mined")
)
await clean("the portfolio")
await shot(page, "5-portfolio")

const account = mined.split("\n")[0]
await page.evaluate(() => navigator.clipboard.writeText("nothing"))
const popup = await ctx.newPage()
await popup.setViewportSize({ width: 400, height: 600 })
await popup.goto(url("popup.html#/portfolio"))
await popup.getByTestId("lost-accounts").waitFor({ timeout: 30_000 })
check("the popup says so too", true)
await shot(popup, "6-popup")
await page.bringToFront()
const modal = page.locator("#copy-address-modal")
const refusedCopy = page.getByText("Address not copied")
/** The wallet refused: in a message where a copy was asked, in the window where a QR code was. */
const refused = async (what: string, file: string) => {
  // the wallet looks the account up on the chain first, so a slow testnet read delays the answer
  await refusedCopy
    .or(modal.getByText(/can't be used on Silt mainnet/))
    .first()
    .waitFor({ timeout: 30_000 })
    .catch(() => {})
  await page.waitForTimeout(500)
  const told = (await refusedCopy.count()) > 0
  const text = (await modal.isVisible()) ? await modal.innerText() : ""
  check(`${what}: refused, with the reason`, told || /can't be used on Silt mainnet/.test(text))
  check(`${what}: the full address isn't shown`, !(await page.innerText("body")).includes(account))
  await shot(page, file)
}
// the card's own Receive, for the account it shows
await page.getByRole("button", { name: "Receive", exact: true }).first().click()
await refused("Receive on the card", "7-receive-card")
// the picker that the card opens: a QR code and a copy icon on the account's row. 4.4: on a custom
// node the card is "Receive SILT"; "Fund your account" and the faucet are the testnet's only
for (const [i, what] of [
  [0, "the picker's QR code"],
  [1, "the picker's copy icon"],
] as const) {
  await page.reload()
  await page.getByText("Receive SILT", { exact: true }).waitFor({ timeout: 30_000 })
  await page.getByRole("button", { name: "Receive", exact: true }).last().click()
  await modal.waitFor()
  await modal.getByText("Mined", { exact: true }).waitFor()
  // close, then the row's icons; the row itself is the last thing pressed
  const icons = modal.locator("button:has(svg)").filter({ hasNotText: /\S/ })
  console.log(`     icons in the picker: ${await icons.count()}`)
  await icons.nth((await icons.count()) - 2 + i).click()
  await refused(what, `7-receive-picker-${i}`)
}
await page.bringToFront()
check("nothing was copied", (await clip()) === "nothing", await clip())

// ---- the same words the usual way, beside it ----
await page.reload()
await words("mnemonic", "Usual")
check("the same words' usual account isn't a duplicate", await add.isEnabled())
await add.click()
await page.getByText("Account imported").waitFor({ timeout: 30_000 })
await page.waitForTimeout(3000)
const both: string = await page.evaluate(async () =>
  JSON.stringify(
    ((await (globalThis as any).chrome.storage.local.get("keyring")) as any).keyring.accounts.map(
      (a: any) => a.address
    )
  )
)
check(
  "both accounts are in the wallet",
  both.includes(account) && both.includes(usual.split("\n")[0]),
  both
)
await shot(page, "7-both")

// ---- mainnet can't be reached ----
await set({
  siltMainnet: { genesis: TESTNET, sequence: 1, at: Date.now(), noticed: true },
  siltNetwork: {
    id: "custom",
    name: "Silt mainnet (stand-in)",
    endpoint: "ws://127.0.0.1:9",
    genesis: TESTNET,
    explorer: "",
  },
})
await page.reload()
await words("mined", "Mined 2")
await page.getByTestId("earlier-unchecked").waitFor({ timeout: 30_000 })
check("no connection: can't check yet, never fine", true)
await shot(page, "8-unchecked")
process.exit((await finish()) ? 1 : 0)
