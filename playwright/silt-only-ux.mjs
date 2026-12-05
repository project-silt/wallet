// Read-only mainnet checks in a disposable browser profile.
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { chromium, expect } from "@playwright/test"
import { encodeAddress } from "@polkadot/util-crypto"
import { checkHistoryStates } from "./silt-history-states.mjs"

const endpoint = "https://rpc.siltnetwork.org/"
const extension = resolve(process.argv[2] || "apps/extension/dist/chrome-mv3")
const manifest = JSON.parse(await readFile(join(extension, "manifest.json"), "utf8"))
assert.ok(manifest.host_permissions.includes(endpoint + "*"), "Use the Silt mainnet build")
const profile = await mkdtemp(join(tmpdir(), "silt-only-ux-"))
let context
try {
  context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.SILT_CHROMIUM || chromium.executablePath(),
    headless: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--disable-sync", "--disable-extensions-except=" + extension, "--load-extension=" + extension],
  })
  const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker")
  const origin = worker.url().split("/").slice(0, 3).join("/")
  let wrongGenesis = true
  let offline = false
  let requests = 0
  await context.route(endpoint, async (route) => {
    const { id, method } = route.request().postDataJSON()
    assert.match(method, /^(chain_get|state_get|state_queryStorageAt$|state_call$|system_chain$)/)
    requests++
    if (offline) return route.abort("internetdisconnected")
    if (wrongGenesis && method === "chain_getBlockHash") {
      await route.fulfill({ json: { jsonrpc: "2.0", id, result: "0x" + "00".repeat(32) } })
    } else {
      await route.continue()
    }
  })
  const page = context.pages().find(p => p.url().startsWith(origin + "/onboarding")) || await context.newPage()
  await page.goto(origin + "/onboarding.html")
  await page.getByTestId("onboarding-get-started-button").click()
  const password = randomBytes(24).toString("hex")
  await page.locator('input[name="password"]').fill(password)
  await page.locator('input[name="passwordConfirm"]').fill(password)
  await page.getByTestId("onboarding-password-confirm-button").click()
  await page.getByTestId("silt-watch-account").click()
  await page.locator("#silt-watch-name").fill("Mainnet observer")
  const watchAddress = encodeAddress(randomBytes(32), 42)
  await page.locator("#silt-watch-address").fill(watchAddress)
  await page.locator("#silt-watch-save").click()
  await page.getByTestId("onboarding-enter-talisman-button").click()
  await expect(page.locator("#silt-error")).toContainText("Genesis mismatch")
  assert.ok(requests > 0, "A fresh wallet should try its pinned network automatically")
  await expect(page.locator("#silt-balance")).toHaveText("—")
  wrongGenesis = false
  offline = true
  const retry = page.getByRole("button", {name:"Retry", exact:true})
  await retry.click()
  await expect(page.getByText("Could not load balances from Silt mainnet.")).toBeVisible()
  offline = false
  await retry.click()
  await expect(page.locator("#silt-balance")).toHaveText("0", {timeout:25000})
  await expect(page.locator("#silt-send")).toBeDisabled()

  const settings = await context.newPage()
  await settings.goto(origin + "/dashboard.html#/settings/general")
  await settings.getByRole("checkbox", {name:"Blur balances"}).press("Space")
  await expect(settings.getByRole("checkbox", {name:"Blur balances"})).toBeChecked()
  await expect(page.locator("#silt-balance")).toHaveText("••••")
  await settings.getByRole("link", {name:"Silt Network",exact:true}).click()
  await expect(settings.getByRole("status").filter({hasText:"Selected network"})).toHaveText("Selected network: Silt mainnet")
  await expect(settings.locator("#silt-endpoint")).toBeHidden()
  await settings.getByText("Advanced", {exact:true}).click()
  await expect(settings.locator("#silt-endpoint")).toBeVisible()
  await settings.getByLabel("Add Account", {exact:true}).click()
  const actions = settings.getByRole("button", { name: /^(Create a Silt account|Restore a recovery phrase|Import encrypted Silt backup|Watch a Silt address)$/ })
  await expect(actions).toHaveCount(4)
  await expect(settings.getByText(/Watch Ethereum Account|Watch Substrate Account|Watch Solana Account/)).toHaveCount(0)
  await settings.locator("#silt-watch-add").click()
  await settings.locator("#silt-watch-name").fill("Second observer")
  // A public receipt supplies the independent reference for a previously received payment.
  const receiptId = process.env.SILT_PUBLIC_TRANSFER_ID
  let reference
  if (receiptId) {
    assert.match(receiptId, /^0x[0-9a-f]{64}$/)
    const reply = await fetch(endpoint + "history/v1/transactions/" + receiptId)
    assert.ok(reply.ok, "Public transfer lookup failed")
    const { genesis, transaction } = await reply.json()
    assert.equal(genesis, "0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b")
    assert.equal(transaction.txId, receiptId)
    assert.equal(transaction.success, true)
    assert.equal(transaction.transfers.length, 1)
    reference = transaction
  }
  await settings.locator("#silt-watch-address").fill(encodeAddress(reference?.transfers[0].to || randomBytes(32), 42))
  await settings.locator("#silt-watch-save").click()
  await settings.getByRole("button", {name:/All Accounts/}).click()
  const list = settings.getByRole("region", {name:"All Accounts"})
  await expect(list.getByRole("list").getByRole("button")).toHaveCount(2)
  await expect(list.getByRole("button", {name:/Mainnet observer/})).toContainText("•••• SILT")
  await expect(list.getByRole("heading", {name:"SILT portfolio free balance"}).locator("..")).toContainText("•••• SILT")

  const popup = await context.newPage()
  await popup.setViewportSize({width:400, height:600})
  await popup.goto(origin + "/" + manifest.action.default_popup)
  await expect(popup.getByRole("button", {name:"Recent transactions"})).toBeVisible()
  await popup.getByRole("button", {name:"More"}).click()
  await expect(popup.getByText("Silt Network", {exact:true})).toBeVisible()
  await expect(popup.getByText(/Address Book|Buy\/Sell|Swap|Manage Networks/)).toHaveCount(0)
  await popup.getByRole("button", {name:"Manage Accounts", exact:true}).click()
  await expect(popup.getByText("Mainnet observer", {exact:true})).toBeVisible()
  await popup.getByRole("button", {name:"Actions for Mainnet observer", exact:true}).click()
  await expect(popup.getByText("Copy address", {exact:true})).toBeVisible()
  await expect(popup.getByText(/Scan missing tokens|View on explorer|Proxies/)).toHaveCount(0)

  if (reference) {
    await list.getByRole("button", {name:/Second observer/}).click()
    await settings.locator("#silt-activity").click()
    const movement = reference.transfers[0]
    const whole = BigInt(movement.amountGrains) / 1_000_000_000n
    const fraction = (BigInt(movement.amountGrains) % 1_000_000_000n).toString().padStart(9, "0").replace(/0+$/, "")
    const units = whole.toLocaleString("en-US") + (fraction ? "." + fraction : "")
    const block = new RegExp("Block\\s+#?" + reference.height.toLocaleString("en-US").replaceAll(",", ",?"), "i")
    const incoming = settings.locator(".silt-history-list li").filter({hasText: receiptId}).filter({hasText: "Received"})
    await expect(incoming).toHaveCount(1, {timeout:25000})
    await expect(incoming).toContainText(block)
    await expect(incoming).toContainText("••••")
    await page.goto(origin + "/dashboard.html#/settings/general")
    await page.getByRole("checkbox", {name:"Blur balances"}).press("Space")
    await expect(incoming).toContainText(units + " " + movement.asset)
    await expect(incoming).toContainText(reference.status === "finalized" ? "Finalized" : "Mined")
    await incoming.locator("summary").click()
    await expect(incoming.getByText(receiptId, {exact:true})).toBeVisible()
    await expect(incoming.getByText(encodeAddress(movement.from, 42), {exact:true})).toBeVisible()
    console.log("PASS historical incoming transfer in a fresh watch-only wallet:", receiptId, "block", reference.height, units, movement.asset)
  }

  await checkHistoryStates(context, origin, watchAddress)

  console.log("PASS automatic mainnet, wrong-genesis rejection and retry, balance privacy, Silt-only accounts and settings")
} finally {
  await context?.close()
  await rm(profile, {recursive: true, force: true})
}
