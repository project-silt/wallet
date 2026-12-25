// The address rules (ADDRESS-WORDING.md) in the built extension, on a live chain: a fresh
// wallet, funded by FUNDER_SEED (or //Alice on a dev chain), sends to each kind of address.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… [FUND=2] [EXT=dist] [SHOTS=dir] node addresses.ts
//
// Checks: Bittensor, Polkadot, hex and silt_-typo addresses are refused with their own
// message; a known 5… address gets "✓ Silt account" and goes straight to the review; an unknown
// 5… address stops on the red screen, where Enter goes back and Continue needs the tick box;
// once ticked, the send is signed and lands. Spends FUND SILT from the funder (default 2).
import { randomBytes } from "node:crypto"
import { createAccount, openWallet } from "./wallet.ts"

const STOP_TITLE = "This address has never been used on Silt"
const { devSend, funder, client } = await import("./devtx.ts")
const { transferSilt } = await import("./lib/calls.ts")
const core = await import(
  `${process.env.SILT_CORE_NODE ?? new URL("./.core-node", import.meta.url).pathname}/bittensor_core_wasm.js`
)

const { tab, url, shot, check, finish } = await openWallet("addresses")
await createAccount(tab, url)

await tab.goto(url("popup.html?embedded#/receive"))
const own = (await tab.getByTestId("address").innerText()).trim()
const fund = BigInt(process.env.FUND ?? "2") * 1_000_000_000n
const funded = await devSend(funder, transferSilt(own, fund))
check("fund the new account", funded.ok, funded.error)

// ---- the account's own silt_ address (option A) ----
const { decodeSiltAddress, encodeSiltAddress } = await import(
  "../apps/extension/src/ui/silt/chain/siltAddress.ts"
)
const shownSilt = await tab
  .getByTestId("silt-address")
  .innerText({ timeout: 15_000 })
  .then(
    (t) => t.trim(),
    () => ""
  )
check(
  "Receive shows a silt_ address",
  /^silt_[A-Za-z0-9_-]{99}$/.test(shownSilt),
  shownSilt.slice(0, 14)
)
let names = ""
try {
  const view = core.Keypair.fromHashedDescriptor(decodeSiltAddress(shownSilt), 42)
  names = view.ss58Address
  view.free()
} catch (e) {
  names = String(e)
}
check("it decodes, with bittensor-core, to the account's 5… address", names === own, names)
check(
  'with an "Other format" switch beside it',
  (await tab.getByTestId("other-format").count()) === 1
)
await shot(tab, "receive-silt")

// ---- the Send screen ----
const unknown = core.ss58Encode(new Uint8Array(randomBytes(32)), 42) as string
const polkadot = core.ss58Encode(core.ss58Decode(funder.ss58Address), 0) as string
const silt =
  "silt_AgQHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHR47Q4qOeF2M"
const typo = `${silt.slice(0, 40)}${silt[40] === "B" ? "C" : "B"}${silt.slice(41)}`

const openSend = async () => {
  await tab.goto(url("popup.html?embedded#/"))
  await tab.reload()
  await tab.getByRole("button", { name: "Send", exact: true }).click()
  await to.waitFor({ timeout: 30_000 })
}
const to = tab.getByLabel("To", { exact: true })
const result = tab.getByTestId("recipient-result")
const review = tab.getByRole("button", { name: "Review", exact: true })
const mark = (text: string) =>
  tab
    .getByTestId("recipient-mark")
    .filter({ hasText: text })
    .first()
    .waitFor({ timeout: 15_000 })
    .then(
      () => true,
      () => false
    )
/** Pick who to pay, then the amount. */
const pay = async (address: string, amount: string) => {
  await to.fill(address)
  await result.click()
  await tab.getByLabel("Amount", { exact: true }).fill(amount)
}
await openSend()

const refused = async (name: string, address: string, text: string) => {
  await to.fill(address)
  const shown = await tab
    .getByText(text)
    .first()
    .waitFor({ timeout: 10_000 })
    .then(
      () => true,
      () => false
    )
  check(name, shown && !(await result.isVisible()))
  await shot(tab, `refused-${name.split(" ")[0]}`)
}
await refused("tao_ address blocked", silt.replace("silt_", "tao_"), "That's a Bittensor address")
await refused("Polkadot-format address blocked", polkadot, "address on another network")
await refused("EVM 0x address blocked", `0x${"ab".repeat(20)}`, "address on another network")
await refused("silt_ typo named", typo, "This address has a typo")

// known: the funder has sent transactions, so its nonce is above 0
await to.fill(funder.ss58Address)
check("known 5… address marked ✓ Silt account", await mark("✓ Silt account"))
await shot(tab, "known-mark")
await result.click()
await tab.getByLabel("Amount", { exact: true }).fill("0.01")
await mark("✓ Silt account")
await shot(tab, "send-amount")
await review.click()
const confirm = tab.getByRole("button", { name: "Confirm and sign" })
await confirm.waitFor({ timeout: 30_000 })
check(
  "known 5… address goes straight to the review",
  !(await tab.getByText(STOP_TITLE).isVisible())
)
await shot(tab, "known-review")
await tab.getByRole("button", { name: "Cancel" }).click()

// unknown
await openSend()
await pay(unknown, "0.01")
await review.click()
const stop = tab.getByTestId("unknown-recipient")
await stop.waitFor({ timeout: 30_000 })
check("unknown 5… address stops on the red screen", await tab.getByText(STOP_TITLE).isVisible())
const cont = stop.getByRole("button", { name: "Continue" })
check("Continue needs the tick box", await cont.isDisabled())
check(
  "Go back has the focus",
  await stop.getByRole("button", { name: "Go back" }).evaluate((b) => b === document.activeElement)
)
await shot(tab, "unknown-stop")
await tab.keyboard.press("Enter")
const back = await review.waitFor({ timeout: 10_000 }).then(
  () => true,
  () => false
)
check("Enter goes back", back && !(await stop.isVisible()))

await review.click()
await stop.waitFor({ timeout: 30_000 })
await stop.getByLabel("I've checked this address comes from a Silt wallet").check()
check("ticked: Continue is enabled", await cont.isEnabled())
await cont.click()
await confirm.waitFor({ timeout: 30_000 })
check(
  "after Continue the review shows it as confirmed",
  await tab.getByText("Confirmed by you").isVisible()
)
await shot(tab, "unknown-review")
await confirm.click()
const pw = tab.getByLabel("Password")
if (await pw.isVisible().catch(() => false)) {
  await pw.fill(PASSWORD)
  await tab
    .getByRole("button", { name: /Unlock|Confirm/ })
    .last()
    .click()
}
const landed = await tab
  .getByRole("heading", { name: "Done" })
  .waitFor({ timeout: 90_000 })
  .then(
    () => true,
    () => false
  )
check("the confirmed send is signed and lands", landed)
await shot(tab, "unknown-sent")
const nonce = await client.nonce(own).catch(() => -1)
check("the wallet account's nonce went up", nonce === 1, `nonce ${nonce}`)

// ---- a fresh Silt Wallet 4 account's silt_ address: straight through, no stop ----
const fresh = core.Keypair.fromSeed(new Uint8Array(randomBytes(32)), core.CryptoType.MlDsa65Fixed)
const freshSilt = encodeSiltAddress(fresh.hashedDescriptor)
const freshAccount = fresh.ss58Address as string
fresh.free()
await openSend()
await pay(freshSilt, "0.02")
await review.click()
await confirm.waitFor({ timeout: 30_000 })
await tab
  .getByRole("heading", { name: /^Send 0\.02 SILT to/ })
  .waitFor({ timeout: 30_000 })
  .catch(() => {})
check(
  "a new account's silt_ goes straight to the review",
  !(await tab.getByTestId("unknown-recipient").isVisible())
)
check(
  "the review pays the account it names",
  (await tab.locator("body").innerText()).includes(freshAccount.slice(0, 6))
)
await shot(tab, "silt-review")
await confirm.click()
const landed2 = await tab
  .getByRole("heading", { name: "Done" })
  .waitFor({ timeout: 90_000 })
  .then(
    () => true,
    () => false
  )
check("the silt_ send lands", landed2)
const final = await tab
  .getByTestId("finality")
  .filter({ hasText: /✓ Final/ })
  .waitFor({ timeout: 120_000 })
  .then(
    () => true,
    () => false
  )
check("and the wallet says when it is final", final)
await shot(tab, "sent-final")
const got = await client.call<string | null>("state_getStorage", [
  `0x${Buffer.from((await client.runtime()).storageKey("System", "Account", [freshAccount])).toString("hex")}`,
])
check("the account behind the silt_ address received SILT", !!got)

// ---- Max leaves room for the fee, and empties the rest ----
await openSend()
await pay(funder.ss58Address, "")
await tab.getByRole("button", { name: "Max" }).click()
await tab.waitForFunction(
  () => Number((document.querySelector('[aria-label="Amount"]') as HTMLInputElement)?.value) > 0,
  undefined,
  { timeout: 30_000 }
)
const max = await tab.getByLabel("Amount", { exact: true }).inputValue()
await review.click()
await confirm.waitFor({ timeout: 30_000 })
await tab.waitForTimeout(2000)
check("Max can be confirmed", await confirm.isEnabled(), `${max} SILT`)
await confirm.click()
const landed3 = await tab
  .getByRole("heading", { name: "Done" })
  .waitFor({ timeout: 90_000 })
  .then(
    () => true,
    () => false
  )
check("and lands", landed3)

const failed = await finish()
client.close()
console.log(failed ? `${failed} FAILED` : "all address checks passed")
process.exit(failed ? 1 : 0)
