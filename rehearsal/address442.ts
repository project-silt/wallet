// Lee's address rule (ADDRESS-RULE-DEC17.md) with W7's additions, in the package: users only ever
// see 5… addresses. Receive, its copy and the account lists show 5… only, with no Other format
// switch. A pasted silt_ shows only "This is the Silt address 5…." (Send, contacts, watched
// accounts, hotkey lookup); a silt_ typo, tao_ and 0x… get their messages and are never
// converted. A converted silt_ and an unseen 5… both stop at "Silt hasn't seen this address
// before" with the tick, which starts unticked for every new address; the review shows the full
// 5… address. Screenshots for W7: silt_ valid, silt_ typo, tao_ and 0x…, unseen 5…, the review.
// Moves 0.3 test SILT from FUNDER_SEED to a throwaway account; nothing is signed by the wallet.
//
//   CHROMIUM=… EP=wss://testnet… FUNDER_SEED=… EXT=dir KEEP=private-dir SHOTS=dir node address442.ts
import { randomBytes } from "node:crypto"
import { writeFileSync } from "node:fs"
import { generateMnemonic } from "@scure/bip39"
import { wordlist } from "@scure/bip39/wordlists/english.js"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { CryptoType, client, devSend, funder, Keypair } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { siltBalance } from "./lib/reads.ts"
import { encodeSiltAddress } from "./lib/siltAddress.ts"
import { chooseTestnet, openWallet, startImport } from "./wallet.ts"

const keep = process.env.KEEP
if (!keep) throw new Error("Set KEEP to a private folder for the throwaway phrase")
if (!funder) throw new Error("Set FUNDER_SEED")
const { ctx, url, shot, check, finish } = await openWallet("address442")
ctx.setDefaultTimeout(30_000)

const STOP_TEXT =
  "If it came from Bittensor, Polkadot or an exchange, SILT sent to it is lost for good."
const TICK = "I've checked this address comes from a Silt wallet."
const newKey = () => Keypair.fromSeed(new Uint8Array(randomBytes(32)), CryptoType.MlDsa65Fixed)
const fresh = () => {
  const k = newKey()
  return { account: k.ss58Address as string, silt: encodeSiltAddress(k.hashedDescriptor) }
}
const flip = (s: string, i: number) => s.slice(0, i) + (s[i] === "A" ? "B" : "A") + s.slice(i + 1)
/** Everything on the page a person reads, without what they typed into a field. */
const readText = async (p: Page) => (await p.locator("body").innerText()).replace(/\s+/g, " ")

// ---- a throwaway account on the testnet, with a little SILT ----
const words = generateMnemonic(wordlist, 256)
writeFileSync(`${keep}/throwaway-address442.phrase`, words, { mode: 0o600 })
const first = await ctx.newPage()
await first.setViewportSize({ width: 1280, height: 800 })
await startImport(first, url)
await chooseTestnet(first, url)
const add = await ctx.newPage()
await add.setViewportSize({ width: 1280, height: 800 })
await add.goto(url("dashboard.html#/accounts/add/mnemonic"))
await add.getByPlaceholder("Choose a name").fill("Mine")
await add.getByPlaceholder("Enter your 24 recovery words").fill(words)
await add.getByTestId("phrase-account").waitFor()
await add.getByTestId("account-add-mnemonic-import-button").click()
await add.waitForTimeout(4000)
const own: string = await add.evaluate(async () => {
  const chrome = (globalThis as any).chrome
  const all = await chrome.storage.local.get(null)
  const text = JSON.stringify(all)
  return text.match(/"address":"(5[1-9A-HJ-NP-Za-km-z]{47})"/)?.[1] ?? ""
})
check("the account has a 5… address", /^5\w{47}$/.test(own), own)
const funded = await devSend(funder, transferSilt(own, 300_000_000n))
check("funded with 0.3 test SILT", funded.ok, funded.error ?? "")
for (let i = 0; i < 30 && (await siltBalance(client, own)).free === 0n; i++)
  await new Promise((r) => setTimeout(r, 2000))

// ---- what the wallet shows: 5… only ----
const popup = await ctx.newPage()
await popup.setViewportSize({ width: 400, height: 600 })
await popup.goto(url("popup.html?embedded#/portfolio"))
await popup.waitForTimeout(3000)
const home = await readText(popup)
check("the account list shows no silt_ address", !/silt_/.test(home), home.slice(0, 160))
await popup
  .getByRole("button", { name: /^receive$/i })
  .first()
  .click()
const modal = popup.locator("#copy-address-modal")
await modal.waitFor()
await popup.waitForTimeout(1500)
const list = (await modal.innerText()).replace(/\s+/g, " ")
if (list.startsWith("Select account")) await modal.locator("button").nth(-2).click()
await popup.waitForTimeout(2500)
const receive = (await modal.innerText()).replace(/\s+/g, " ")
await shot(popup, "receive")
check("Receive shows the short 5… address", receive.includes(`${own.slice(0, 5)}…${own.slice(-5)}`))
check("Receive shows no silt_", !/silt_/.test(receive), receive.slice(0, 200))
check("no Other format switch", (await modal.getByTestId("other-format").count()) === 0)
await popup.context().grantPermissions(["clipboard-read", "clipboard-write"])
await modal.getByRole("button", { name: "Copy address" }).click()
await popup.waitForTimeout(800)
const copied = await popup.evaluate(() => navigator.clipboard.readText()).catch(() => "")
check("Copy copies the 5… address", copied === own, copied.slice(0, 20))

const dash = await ctx.newPage()
await dash.setViewportSize({ width: 1280, height: 800 })
await dash.goto(url("dashboard.html#/portfolio"))
await dash.waitForTimeout(4000)
const portfolio = await readText(dash)
await shot(dash, "portfolio")
check("the dashboard shows no silt_", !/silt_/.test(portfolio))
check(
  "and no SS58, AccountId, legacy, ML-DSA or v1 account",
  !/SS58|AccountId|legacy|ML-DSA|v1 account/i.test(portfolio)
)

// ---- Send: what an address field says ----
const send = await ctx.newPage()
await send.setViewportSize({ width: 400, height: 600 })
await send.goto(url(`popup.html?embedded#/send?from=${own}`))
await send.getByTestId("token-picker-row").first().click()
const field = send.getByPlaceholder("Enter address")
const typeIn = async (text: string, name: string) => {
  await field.fill(text)
  await send.waitForTimeout(1500)
  await shot(send, name)
  return readText(send)
}

const payee = fresh()
const valid = await typeIn(payee.silt, "1-silt-valid")
check(
  "a pasted silt_: only “This is the Silt address 5….”",
  (await send.getByTestId("address-converted").innerText()) ===
    `This is the Silt address ${payee.account}.`
)
check("and no silt_ anywhere but the field itself", !/silt_/.test(valid), valid.slice(0, 200))

const typo = await typeIn(flip(payee.silt, 40), "2-silt-typo")
check(
  "a silt_ typo: the rule's message",
  typo.includes("This address has a typo: its check digits don't match. Copy it again.")
)
check("and nothing converted", (await send.getByTestId("address-converted").count()) === 0)

const tao = await typeIn(payee.silt.replace("silt_", "tao_"), "3-tao")
check("tao_ refused as Bittensor's", tao.includes("That's a Bittensor address"))
const evm = await typeIn(`0x${"ab".repeat(20)}`, "4-0x")
check("0x… refused as another network's", evm.includes("That's an address on another network"))
const hex = await typeIn("ab".repeat(32), "5-hex")
check("raw hex refused", hex.includes("That's an address on another network"))
const dot = await typeIn("15oF4uVJwmo4TdGW7VfQxNLavjCXviqxT9S1MgbjMNHr6Sp5", "6-polkadot")
check("another network's prefix refused", dot.includes("That's an address on another network"))
for (const t of [tao, evm, hex, dot])
  check("never converted", !t.includes("This is the Silt address"))

/** Pick the converted or typed address, an amount, and go to the review. */
const toReview = async (page: Page, to: string) => {
  await page.getByPlaceholder("Enter address").fill(to)
  await page.waitForTimeout(1500)
  await page.keyboard.press("Enter")
  // the amount field is filled once the form has come back from the recipient list
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(1000)
    const amount = page.locator("input").first()
    await amount.fill("0.01", { timeout: 30_000 })
    if ((await amount.inputValue()) === "0.01") break
  }
  const review = page.locator("[data-testid=component-review-button]:not([disabled])")
  await review.waitFor({ timeout: 60_000 }).catch(async (e) => {
    await shot(page, "send-form-stuck")
    console.log((await readText(page)).slice(0, 600))
    throw e
  })
  await review.click()
}

// a converted silt_ goes through the same unseen check
await toReview(send, payee.silt)
const stop = send.getByTestId("unknown-recipient")
const stopped = await stop.waitFor({ timeout: 45_000 }).then(
  () => true,
  () => false
)
await send.waitForTimeout(800)
await shot(send, "7-converted-silt-stopped")
check("a converted silt_ never seen by Silt: the stop screen", stopped)
if (stopped) {
  const text = (await stop.innerText()).replace(/\s+/g, " ")
  check("its title", text.includes("Silt hasn't seen this address before"))
  check("its text", text.includes(STOP_TEXT))
  check("its tick", text.includes(TICK))
  check(
    "the full 5… address on it",
    (await stop.getByTestId("address-groups").innerText()).replace(/\s+/g, "") === payee.account
  )
  check("no silt_ on it", !/silt_/.test(text))
  await stop.getByText(TICK).click()
  check("ticked", await stop.getByRole("button", { name: "Continue" }).isEnabled())
  await stop.getByRole("button", { name: "Go back" }).click()
}
await send.close()

// the tick starts unticked for another address
const other = fresh()
const send2 = await ctx.newPage()
await send2.setViewportSize({ width: 400, height: 600 })
await send2.goto(url(`popup.html?embedded#/send?from=${own}`))
await send2.getByTestId("token-picker-row").first().click()
await toReview(send2, other.account)
const stop2 = send2.getByTestId("unknown-recipient")
await stop2.waitFor({ timeout: 45_000 })
await send2.waitForTimeout(800)
await shot(send2, "8-unseen-5")
check("an unseen 5…: the stop screen", await stop2.isVisible())
check(
  "its tick starts unticked, Continue off",
  await stop2.getByRole("button", { name: "Continue" }).isDisabled()
)
check(
  "the full 5… address on it",
  (await stop2.getByTestId("address-groups").innerText()).replace(/\s+/g, "") === other.account
)
await stop2.getByText(TICK).click()
await stop2.getByRole("button", { name: "Continue" }).click()
await send2.waitForTimeout(1500)
await shot(send2, "9-review")
const reviewText = await readText(send2)
const groups = await send2.getByTestId("address-groups").allInnerTexts()
check(
  "the review shows the full 5… address before signing",
  groups.some((g) => g.replace(/\s+/g, "") === other.account),
  groups.join(" / ").slice(0, 200)
)
check("the review shows no silt_", !/silt_/.test(reviewText))
check("no Other format on the review", (await send2.getByTestId("other-format").count()) === 0)
await send2.close()

// ---- the other address fields ----
const contact = fresh()
await dash.goto(url("dashboard.html#/settings/address-book"))
await dash.getByRole("button", { name: "Add a contact" }).first().click()
await dash.getByPlaceholder("Contact name").fill("Friend")
await dash.getByPlaceholder("Address", { exact: true }).fill(contact.silt)
await dash.waitForTimeout(1500)
await shot(dash, "10-contact-silt")
check(
  "a contact: “This is the Silt address 5….”",
  (await dash
    .getByTestId("address-converted")
    .innerText()
    .catch(() => "")) === `This is the Silt address ${contact.account}.`
)
await dash.getByRole("button", { name: "Save" }).click()
await dash.waitForTimeout(2000)
const book = await readText(dash)
check("saved and listed by its 5… address only", !/silt_/.test(book), book.slice(0, 200))

const watched = fresh()
await dash.goto(url("dashboard.html#/accounts/add/watched"))
await dash.getByPlaceholder("Choose a name").fill("Watched")
await dash.getByPlaceholder("Enter a Silt address").fill(watched.silt)
await dash.waitForTimeout(1500)
await shot(dash, "11-watched-silt")
check(
  "a watched account: “This is the Silt address 5….”",
  (await dash
    .getByTestId("address-converted")
    .innerText()
    .catch(() => "")) === `This is the Silt address ${watched.account}.`
)
await dash.getByPlaceholder("Enter a Silt address").fill(flip(watched.silt, 60))
await dash.waitForTimeout(1500)
check(
  "and its typo message",
  (await readText(dash)).includes("This address has a typo: its check digits don't match.")
)

await dash.evaluate(async () => {
  const chrome = (globalThis as any).chrome
  const { settings = {} } = await chrome.storage.local.get("settings")
  await chrome.storage.local.set({ settings: { ...settings, subnetDeveloperMode: true } })
})
await dash.goto(url("dashboard.html#/settings/subnet-tools"))
const hot = fresh()
await dash.getByPlaceholder("Hotkey address").fill(hot.silt)
await dash.waitForTimeout(2000)
await shot(dash, "12-hotkey-silt")
check(
  "a hotkey lookup: “This is the Silt address 5….”",
  (await dash
    .getByTestId("address-converted")
    .innerText()
    .catch(() => "")) === `This is the Silt address ${hot.account}.`
)
const tools = await readText(dash)
check("Subnet tools show no silt_ but in the field", !/silt_/.test(tools))

process.exit((await finish()) ? 1 : 0)
