// W7's last condition before publishing: a registration review that stops when the network changes,
// one real registration, a refused second one, a connect and a transfer, with the exact store
// package, on a private chain that starts with the launch runtime.
//   EXT=<package> EP=ws://127.0.0.1:PORT CODE_SHA256=… SPEC=… CHROMIUM=… SILT_CORE_NODE=… KEEP=… SHOTS=…
import { createHash } from "node:crypto"
import { makeAccount, sendOrStop } from "./account42.ts"
import { CryptoType, client, core, funder, Keypair } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { SiltClient } from "./lib/client.ts"
import { registration, siltBalance } from "./lib/reads.ts"
import { formatAmount, parseAmount } from "./lib/units.ts"
import { openCustomNode, openRegisterSubnet, openWallet } from "./wallet.ts"

const EP = process.env.EP as string
const genesis = await client.genesisHash()
const code = (await client.call("state_getStorage", ["0x3a636f6465", genesis])) as string
const sha = createHash("sha256")
  .update(Buffer.from(code.slice(2), "hex"))
  .digest("hex")
const version = (await client.call("state_getRuntimeVersion", [])) as { specVersion: number }
const runtime = `${sha}, spec ${version.specVersion}`
if (sha !== process.env.CODE_SHA256 || String(version.specVersion) !== process.env.SPEC)
  throw new Error(`not the runtime asked for (CODE_SHA256, SPEC): ${runtime}`)

const silt = async (a: string) => (await siltBalance(client, a)).free
const netuids = async () =>
  (await client.storageMap<boolean>("SubtensorModule", "NetworksAdded"))
    .filter(([, on]) => on)
    .map(([k]) => Number([k].flat()[0]))
const owner = async (n: number) =>
  String(await client.storage("SubtensorModule", "SubnetOwner", [n]))
const flat = (s: string) => s.replace(/\n+/g, " | ")

const wallet = await openWallet("register-local")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(45_000)
process.on("uncaughtException", async (e) => {
  console.log(`FAIL it ran to the end (${String(e).slice(0, 300)})`)
  for (const [i, p] of ctx.pages().entries()) {
    console.log(
      `     page ${i}: ${p.url()} ${flat(
        await p
          .locator("body")
          .innerText()
          .catch(() => "")
      ).slice(0, 500)}`
    )
    await shot(p, `rl-stopped-${i}`).catch(() => {})
  }
  process.exit(1)
})
check("the chain's genesis code is the launch runtime", true, runtime)
const { tab, own } = await makeAccount(wallet, "Subnet owner")

// ---- the private chain, as a custom node ----
await openCustomNode(tab, url)
await tab.getByPlaceholder("wss://…").fill(EP)
await tab.getByPlaceholder("0x…").fill("")
await tab.getByRole("button", { name: "Save network" }).click()
await tab.getByRole("button", { name: "Confirm and save" }).waitFor()
check("the node's genesis hash is shown", (await tab.getByText(genesis).count()) > 0, genesis)
await tab.getByRole("button", { name: "Confirm and save" }).click()
await tab.getByText("Network saved").waitFor()

// ---- registration ----
const price = (await registration(client)).cost
console.log(`     the chain's price is ${formatAmount(price, 9)} SILT`)
await sendOrStop(check, "fund it", funder, transferSilt(own, price * 4n + parseAmount("5")))
const openForm = async () => {
  await tab.goto(url("dashboard.html#/bittensor/subnets"))
  await tab.reload()
  await openRegisterSubnet(tab, url)
  await tab.getByText("Price now").waitFor()
  await tab.waitForTimeout(4000)
}

// ---- the network changes while the review is open: nothing can be signed ----
await openForm()
await tab.getByRole("button", { name: "Review", exact: true, disabled: false }).click()
await tab
  .locator("button:not([disabled])", { hasText: /^Register$/ })
  .last()
  .waitFor()
await tab.waitForTimeout(2500)
const other = await ctx.newPage()
await other.goto(url("dashboard.html#/settings/general"))
const stored = () =>
  other.evaluate(() => (globalThis as any).chrome.storage.local.get(["siltNetwork", "siltSent"]))
const own0 = { nonce: await client.nonce(own), free: await silt(own) }
const { siltNetwork, siltSent } = await stored()
const testnet = new SiltClient("wss://testnet-rpc.siltnetwork.org", core)
const there = await testnet.nonce(own)
await other.evaluate(() => (globalThis as any).chrome.storage.local.remove("siltNetwork"))
await tab.waitForTimeout(6000)
await shot(tab, "rl-0-network-changed")
check(
  "network change: the registration review says why it stops",
  (await tab.getByText(/moved to another network since this was prepared/).count()) > 0
)
const signs = tab.locator("button", { hasText: /^Register$/ })
check(
  "network change: and can't be signed",
  (await tab.locator("button:not([disabled])", { hasText: /^Register$/ }).count()) === 0
)
// pressed all the same, then time for two blocks
await signs.evaluateAll((all) => {
  for (const b of all as HTMLButtonElement[]) {
    b.disabled = false
    b.click()
  }
})
await tab.waitForTimeout(26_000)
check(
  "network change: pressed anyway, nothing is signed or sent on either chain",
  (await client.nonce(own)) === own0.nonce &&
    (await silt(own)) === own0.free &&
    (await testnet.nonce(own)) === there &&
    JSON.stringify((await stored()).siltSent) === JSON.stringify(siltSent)
)
testnet.close()
await other.evaluate(
  (n) => (globalThis as any).chrome.storage.local.set({ siltNetwork: n }),
  siltNetwork
)
await other.close()

await openForm()
await shot(tab, "rl-1-form")
await tab.getByRole("button", { name: "Review", exact: true, disabled: false }).click()
await tab.getByTestId("review-title").waitFor()
await tab.waitForTimeout(2500)
await shot(tab, "rl-2-review")
const title = await tab.getByTestId("review-title").innerText()
const said = await tab.getByTestId("review-details").innerText()
console.log(`     ${title}: ${flat(said)}`)
const modal = flat(await tab.locator("body").innerText())
check("the review says the price is burned", /burn is destroyed\. It is not refunded/i.test(modal))
check("and promises no deposit back", !/refundable deposit/i.test(modal))
const amounts = [...said.matchAll(/([\d,]+(?:\.\d+)?) SILT/g)].map((m) => parseAmount(m[1]))
const most = amounts.reduce((a, b) => a + b, 0n)
const before = { free: await silt(own), nets: await netuids(), nonce: await client.nonce(own) }
await tab
  .locator("button:not([disabled])", { hasText: /^Register$/ })
  .last()
  .click()
const step = tab.getByTestId("tx-progress")
await step.waitFor()
await step.getByText("Success", { exact: true }).waitFor({ timeout: 120_000 })
await shot(tab, "rl-3-result")
check("the registration lands", true, await step.getByTestId("tx-hash").innerText())
await step.getByRole("button", { name: "Close" }).click()
const after = { free: await silt(own), nets: await netuids(), nonce: await client.nonce(own) }
const fresh = after.nets.filter((n) => !before.nets.includes(n))
const paid = before.free - after.free
check("signed once", after.nonce === before.nonce + 1)
check(
  "one new subnet, owned by the account",
  fresh.length === 1 && (await owner(fresh[0])) === own,
  `SN${fresh}`
)
check(
  "it cost no more than the burn and the fee in the review",
  paid <= most,
  `paid ${formatAmount(paid, 9)} of at most ${formatAmount(most, 9)} SILT`
)
// from the list, as a person would: its address sends you back there until the list knows it
await tab.goto(url("dashboard.html#/bittensor/subnets"))
await tab.reload()
await tab.getByText(`Subnet ${fresh[0]}`, { exact: true }).first().click()
await tab.waitForURL(new RegExp(`/bittensor/subnets/${fresh[0]}$`))
await tab.waitForTimeout(6000)
await shot(tab, "rl-4-page")
await tab.getByRole("tab", { name: "Validators" }).click()
await tab.getByTestId("token-picker-row").first().waitFor()
await tab.waitForTimeout(2500)
await shot(tab, "rl-4-subnet")
const row = flat(await tab.getByTestId("token-picker-row").first().innerText())
// 4.4 (68f3501): the subnet page lists the owner's hotkey without a "Subnet owner" mark
check(
  "the wallet shows the new subnet, with your hotkey in its list",
  row.includes(`${own.slice(0, 5)}…${own.slice(-5)}`) && !/Subnet owner/.test(row),
  row
)

// ---- the second one ----
await openForm()
await shot(tab, "rl-5-second")
const early = tab.getByTestId("registration-early")
check(
  "a second registration says when the next one opens",
  await early.isVisible(),
  await early.innerText().catch(() => "")
)
check(
  "and can't be reviewed",
  await tab.getByRole("button", { name: "Review", exact: true }).isDisabled()
)

// ---- a site: connect, then a transfer it asks for ----
const origin = "https://testnet.siltapp.io/wallet-rehearsal-page"
await ctx.route(origin, (r) =>
  r.fulfill({ contentType: "text/html", body: "<!doctype html><title>site</title>" })
)
const site = await ctx.newPage()
await site.goto(origin)
const next = () => ctx.waitForEvent("page", { timeout: 20_000 })
const coming = next()
await site.evaluate(
  'void (window.enabling = window.injectedWeb3["silt-wallet"].enable("Rehearsal").then((i) => { window.injected = i; return "ok" }, (e) => String(e.code ?? e)))'
)
const win = await coming
await win.setViewportSize({ width: 400, height: 630 })
await win.getByText("Subnet owner", { exact: true }).click()
await shot(win, "rl-6-connect")
await win.getByRole("button", { name: /^Connect( \d+)?$/ }).click()
check("the site is connected", (await site.evaluate("window.enabling")) === "ok")

const to: string = Keypair.fromSeed(new Uint8Array(32).fill(7), CryptoType.MlDsa65Fixed).ss58Address
const send = async (amount: string) => {
  const page = await ctx.newPage()
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto(url(`popup.html#/send?from=${own}`))
  await page.waitForTimeout(3000)
  await page.getByTestId("token-picker-row").first().waitFor()
  await page.getByTestId("picker-token-name").getByText("SILT", { exact: true }).first().click()
  await page.getByPlaceholder("Enter address").fill(to)
  await page.waitForTimeout(1500)
  await page.keyboard.press("Enter")
  await page.locator("input").first().fill(amount)
  await page.locator("[data-testid=component-review-button]:not([disabled])").click()
  const stop = page.getByTestId("unknown-recipient")
  await stop.waitFor({ timeout: 20_000 }).catch(() => {})
  if (await stop.isVisible()) {
    await shot(page, "rl-7-stop")
    await stop.getByText(/I've checked this address/).click()
    await stop.getByRole("button", { name: "Continue" }).click()
    await page.waitForTimeout(800)
  }
  await page.locator("[data-testid=confirm-and-sign]:not([disabled])").waitFor()
  await shot(page, "rl-8-send")
  console.log(`     ${flat(await page.getByTestId("review-details").innerText())}`)
  await page.getByTestId("confirm-and-sign").click()
  await page.locator("[data-testid=tx-progress][data-status=success]").waitFor({ timeout: 120_000 })
  await shot(page, "rl-9-sent")
}
const had = await silt(to)
await send("1.5")
check("1.5 SILT arrives", (await silt(to)) - had === 1_500_000_000n)

const failed = await finish()
client.close()
console.log(
  failed
    ? `\n${failed} FAILED`
    : "\nnetwork change, registration, refusal, connect and transfer: all passed"
)
process.exit(failed ? 1 : 0)
