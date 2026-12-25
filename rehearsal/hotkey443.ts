// 4.4.3 (f) and (m) in the built extension, headless, on the testnet. Signs and sends nothing.
// Register a subnet: the owner hotkey starts empty, the paying account is refused, "Create a
// hotkey" makes and selects one. "Get free test SILT": the Get started card, Receive, the
// account menu and a short balance; it copies the address and opens the faucet.
//
//   CHROMIUM=… EXT=<unpacked build> [SHOTS=dir] node hotkey443.ts
import { chooseTestnet, openWallet, PASSWORD } from "./wallet.ts"
import { untilMainnetAccepted } from "./mainnet443.ts"

const { ctx, tab, url, shot, check, finish } = await openWallet("ui443")
const ok = (p: Promise<unknown>) =>
  p.then(
    () => true,
    () => false
  )
await ctx.grantPermissions(["clipboard-read", "clipboard-write"])

await tab.setViewportSize({ width: 1280, height: 800 })
await tab.goto(url("onboarding.html"))
await tab.getByTestId("onboarding-new-wallet-button").click()
await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
await tab.getByLabel("Repeat password").fill(PASSWORD)
await tab.getByTestId("onboarding-password-confirm-button").click()
// 4.4.3 shows the new words (4.4.2 on live mainnet skipped them): back them up later
await tab.getByTestId("onboarding-backup-later-button").click({ timeout: 60_000 })
await tab.waitForURL(/dashboard\.html#\/portfolio/, { timeout: 60_000 })
await untilMainnetAccepted(tab)
await chooseTestnet(tab, url)
const payer = await tab.evaluate(
  async () =>
    (
      (await chrome.storage.local.get("keyring")).keyring as {
        accounts: { address: string; name: string }[]
      }
    ).accounts[0]
)
console.log(`     payer ${payer.name} ${payer.address.slice(0, 8)}…`)

// ---- (f) Register a subnet ----
// the register form as it first opens: not openRegisterSubnet, which makes a hotkey right away
await tab.evaluate(async () => {
  const { settings = {} } = await chrome.storage.local.get("settings")
  await chrome.storage.local.set({ settings: { ...settings, subnetDeveloperMode: true } })
})
await tab.goto(url("dashboard.html#/settings/subnet-tools"))
await tab
  .getByTestId("subnet-tools-register")
  .getByRole("button", { name: "Register a subnet" })
  .click()
const hk = tab.getByTestId("register-hotkey")
await hk.waitFor()
check(
  "owner hotkey starts empty",
  /Select account/.test(await hk.innerText()),
  await hk.innerText()
)
check(
  "help text is Lee's",
  (await tab.getByTestId("register-hotkey-help").innerText()).trim() ===
    "The owner hotkey is the key that runs the subnet on a server. Use a separate account made only for this, never your main account."
)
check(
  '"Choose the owner hotkey" while empty',
  await tab.getByTestId("register-hotkey-missing").isVisible()
)
const review = tab.getByRole("button", { name: "Review", exact: true })
check("Review is off while the hotkey is empty", await review.isDisabled())
await shot(tab, "f1-empty")
await hk.getByRole("button").click()
await tab.getByText(payer.name, { exact: true }).last().click()
check(
  "picking the paying account is refused with Lee's words",
  await ok(
    tab
      .getByTestId("register-hotkey-same")
      .filter({
        hasText:
          "Use a separate hotkey. Your main account should never be the hotkey, because hotkeys run on servers.",
      })
      .waitFor({ timeout: 10_000 })
  )
)
check("Review stays off", await review.isDisabled())
await shot(tab, "f2-same")
await tab.getByTestId("register-create-hotkey").click()
await tab.getByTestId("mnemonic-acknowledge-button").click()
await tab.getByTestId("mnemonic-reveal-hint").click()
await tab.getByTestId("mnemonic-skip-verification-button").click()
const made = await ok(hk.filter({ hasText: "Subnet hotkey" }).waitFor({ timeout: 30_000 }))
check('"Create a hotkey" makes "Subnet hotkey" and selects it', made, await hk.innerText())
check("no refusal now", (await tab.getByTestId("register-hotkey-same").count()) === 0)
const accounts = await tab.evaluate(
  async () =>
    (
      (await chrome.storage.local.get("keyring")).keyring as {
        accounts: { address: string; name: string; curve?: string }[]
      }
    ).accounts
)
const hot = accounts.find((a) => a.name === "Subnet hotkey")
check(
  "the hotkey is a new ML-DSA account of the wallet's own",
  !!hot && hot.address !== payer.address && hot.curve === "silt-mldsa65",
  JSON.stringify(accounts.map((a) => [a.name, a.curve]))
)
await shot(tab, "f3-created")
// a short balance: the testnet faucet on the form (a new account has no SILT)
const short = tab.getByTestId("registration-short")
if (await ok(short.waitFor({ timeout: 20_000 })))
  check(
    "short of SILT: the faucet link is there",
    await short.getByTestId("faucet-link").isVisible()
  )
else console.log("     (no price yet: shortfall line not shown)")

// ---- (m) Receive and the account menu ----
await tab.goto(url("dashboard.html#/portfolio"))
await tab.reload()
await tab.getByRole("button", { name: "Receive", exact: true }).first().click()
await tab.waitForTimeout(1500)
await shot(tab, "m0-after-receive")
const row = tab.getByTestId("receive-account-row")
if (await ok(row.first().waitFor({ timeout: 5_000 }))) await row.first().click()

const link = tab.getByTestId("faucet-link")
check(
  "Receive: Get free test SILT",
  await ok(link.filter({ hasText: "Get free test SILT" }).first().waitFor({ timeout: 15_000 }))
)
await shot(tab, "m1-receive")
await link.first().click()
await tab.waitForTimeout(3000)
const urls = ctx.pages().map((p) => p.url())
check(
  "it opens the faucet",
  urls.some((u) => u.startsWith("https://testnet.siltapp.io/portal-next/#/faucet")),
  urls.join(" ")
)
const clip = await tab.evaluate(() => navigator.clipboard.readText()).catch(() => "")
check(
  "and copies the address of an account of the wallet",
  accounts.some((a) => clip.includes(a.address)),
  clip.slice(0, 12)
)
for (const p of ctx.pages()) if (p !== tab) await p.close()
await tab.keyboard.press("Escape")
await tab.goto(url(`dashboard.html#/portfolio?account=${payer.address}`))
await tab.reload()
// the account's menu (…) at the top right of the portfolio card, once the page has loaded
await tab.getByText("0.00 SILT").first().waitFor({ timeout: 30_000 })
await tab.waitForTimeout(2000)
await tab.mouse.click(1189, 130)
const found = await ok(tab.getByTestId("account-menu-faucet").waitFor({ timeout: 5_000 }))
await shot(tab, "m2-menu")
if (found) {
  await tab.getByTestId("account-menu-faucet").click()
  await tab.waitForTimeout(3000)
  const clip2 = await tab.evaluate(() => navigator.clipboard.readText()).catch(() => "")
  check(
    "the menu item copies this account's address",
    clip2.includes(payer.address),
    clip2.slice(0, 12)
  )
  check(
    "and opens the faucet",
    ctx.pages().filter((p) => p.url().startsWith("https://testnet.siltapp.io/portal-next/#/faucet"))
      .length >= 1
  )
}
check("account menu: Get free test SILT", found)
if (found) await shot(tab, "m2-menu")
const failed = await finish()
console.log(failed ? `FAILED ${failed}` : "ALL PASSED")
process.exit(failed ? 1 : 0)
