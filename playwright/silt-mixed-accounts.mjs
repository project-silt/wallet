// Run against an unpacked wallet. Use only generated accounts in a fresh browser profile.
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { cp, mkdtemp, readFile, rm } from "node:fs/promises"
import { join, resolve } from "node:path"
import { tmpdir } from "node:os"
import { chromium, expect } from "@playwright/test"
import { decodeAddress, encodeAddress } from "@polkadot/util-crypto"

const extension = resolve(process.argv[2] || "apps/extension/dist/chrome-mv3")
const manifest = JSON.parse(await readFile(join(extension, "manifest.json"), "utf8"))
const profile = await mkdtemp(join(tmpdir(), "silt-mixed-accounts-"))
const password = randomBytes(24).toString("hex")
const watched = encodeAddress(randomBytes(32), 42)
const previous = process.env.SILT_PREVIOUS_EXTENSION
const installation = previous ? join(profile, "extension") : extension
let ctx

async function launch() {
  return chromium.launchPersistentContext(join(profile, "browser"), {
    channel: "chromium",
    executablePath: process.env.SILT_CHROMIUM || chromium.executablePath(),
    headless: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--disable-background-networking", "--disable-sync",
      "--disable-extensions-except=" + installation, "--load-extension=" + installation],
  })
}

async function extensionOrigin() {
  const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker")
  return worker.url().split("/").slice(0, 3).join("/")
}

async function unlockIfNeeded(page) {
  const unlock = page.getByRole("button", {name:"Unlock", exact:true})
  await unlock.or(page.getByRole("heading", {name:"All Accounts", exact:true})).first().waitFor()
  if (await unlock.isVisible()) {
    await page.locator('input[type="password"]').fill(password)
    await unlock.click()
  }
}

async function createSigner(page, name) {
  await page.getByTestId("silt-create-account").click()
  const reveal = page.getByTestId("silt-recovery-words")
  await reveal.locator("button").first().click()
  const words = await reveal.locator("span.notranslate").allTextContents()
  await page.getByTestId("silt-verify-backup").click()
  const index = Number(await page.getByTestId("silt-verify-index").innerText()) - 1
  await page.getByLabel("Account name").fill(name)
  await page.getByTestId("silt-verify-word").fill(words[index])
  await page.getByTestId("silt-save-account").click()
}

try {
  if (previous) await cp(resolve(previous), installation, {recursive:true})
  ctx = await launch()
  const origin = await extensionOrigin()
  let page = ctx.pages().find(p => p.url().startsWith(origin + "/onboarding")) || await ctx.newPage()
  await page.goto(origin + "/onboarding.html")
  await page.getByTestId("onboarding-get-started-button").click()
  await page.locator('input[name="password"]').fill(password)
  await page.locator('input[name="passwordConfirm"]').fill(password)
  await page.getByTestId("onboarding-password-confirm-button").click()
  await createSigner(page, "Everyday")
  await page.getByTestId("onboarding-enter-talisman-button").click()
  await page.locator("#silt-receive").click()
  const signing = await page.locator("#silt-address").innerText()
  if (previous) await page.goto(origin + "/dashboard.html#/accounts/add")
  else await page.getByTestId("sidebar-account-list").getByRole("button", {name:"Add Account"}).click()
  await page.locator("#silt-watch-add").click()
  await page.locator("#silt-watch-name").fill("Observer")
  await page.locator("#silt-watch-address").fill(watched)
  // Leave "Include in my portfolio" at its default on the dashboard form.
  await page.locator("#silt-watch-save").click()
  await expect(page.locator("#silt-watch-only")).toBeVisible()
  await page.locator("#silt-receive").click()
  await expect(page.locator("#silt-address")).toHaveText(watched)
  if (previous) {
    await ctx.close()
    await rm(installation, {recursive:true})
    await cp(extension, installation, {recursive:true})
    ctx = await launch()
    assert.equal(await extensionOrigin(), origin)
    page = await ctx.newPage()
    await page.setViewportSize({width:400, height:600})
    await page.goto(origin + "/" + manifest.action.default_popup)
    await unlockIfNeeded(page)
    await page.setViewportSize({width:1280, height:800})
    await page.goto(origin + "/dashboard.html#/portfolio")
    console.log("Reopened an existing mixed-account profile after updating the extension")
  }
  const all = page.getByRole("button", { name: /All Accounts/i })
  await all.click()
  await expect(page.locator("#silt-address")).toHaveCount(0)

  async function checkDirectory(surface) {
    const directory = surface.getByRole("region", { name: "All Accounts" })
    await expect(directory.getByRole("button", { name: /Everyday.*Account/ })).toBeVisible()
    await expect(directory.getByRole("button", { name: /Observer.*Watch only/ })).toBeVisible()
    await expect(surface.locator("#silt-address, #silt-send")).toHaveCount(0)
    return directory
  }
  await checkDirectory(page)
  await expect(all).toContainText("2 accounts")
  const popup = await ctx.newPage()
  await popup.setViewportSize({width: 400, height: 600})
  await popup.goto(origin + "/" + manifest.action.default_popup)
  for (const surface of [page, popup]) {
    let directory = await checkDirectory(surface)
    await directory.getByRole("button", {name:/Observer/}).click()
    await expect(surface.locator("#silt-send")).toBeDisabled()
    await surface.locator("#silt-receive").click()
    await expect(surface.locator("#silt-address")).toHaveText(watched)
    if (surface === popup) {
      await popup.getByRole("button", { name: "More" }).click()
      await expect(popup.getByText("Send Funds", {exact:true})).toHaveCount(0)
      await popup.getByLabel("Close menu").click()
    }
    await surface.getByLabel("Silt account", {exact:true}).selectOption({label:"All Accounts"})
    directory = await checkDirectory(surface)
    await directory.getByRole("button", {name:/Everyday/}).click()
    const phase = surface.locator(".silt-snapshot")
    await expect(phase).toBeVisible()
    if ((await phase.innerText()).includes("Mined")) {
      await expect(surface.locator("#silt-send")).toBeDisabled()
      await expect(surface.getByText(/Receive SILT and track mining rewards here/)).toBeVisible()
    }
    await surface.locator("#silt-receive").click()
    await expect(surface.locator("#silt-address")).toHaveText(signing)
    await surface.reload()
    await expect(surface.locator("#silt-address")).toHaveText(signing)
    if (surface === page) await all.click()
  }
  // Add a second watched address and opt it into the total.
  const included = encodeAddress(randomBytes(32), 42)
  await page.getByRole("button", {name:"Add Account", exact:true}).click()
  await page.locator("#silt-watch-add").click()
  await page.locator("#silt-watch-name").fill("Treasury")
  await page.locator("#silt-watch-address").fill(included)
  await page.getByRole("checkbox", {name:/Include.*portfolio/}).check()
  await expect(page.getByRole("checkbox", {name:/Include.*portfolio/})).toBeChecked()
  await page.locator("#silt-watch-save").click()
  await expect(page.getByLabel("Silt account", {exact:true})).toHaveValue(included)
  await all.click()
  await expect(all).toContainText("3 accounts")

  // The controlled RPC makes different balances and a failed lookup observable.
  const block = "0x" + "12".repeat(32)
  const funds = new Map([[signing, 2n], [watched, 7n], [included, 3n]].map(([address, amount]) =>
    ["0x01" + Buffer.from(decodeAddress(address)).toString("hex"), amount]))
  let failIncluded = false
  await page.route("http://127.0.0.1:9944/", async route => {
    const {id, method, params} = route.request().postDataJSON()
    let result
    if (method === "chain_getBlockHash" || method === "chain_getFinalizedHead") result = block
    if (method === "system_chain") result = "Account test network"
    if (method === "state_getRuntimeVersion") result = {specName:"silt-pq", specVersion:34}
    if (method === "chain_getHeader") result = {number:"0x9"}
    if (method === "state_call" && params[0] === "SiltApi_consensus_state") result = "0x000001"
    if (method === "state_call" && params[0] === "SiltApi_holder_query") {
      assert.equal(params[2], block)
      assert.match(params[1], /^0x01[0-9a-f]{64}$/)
      const amount = funds.get(params[1]) ?? 0n
      const wire = Buffer.alloc(1 + 24 + 1 + 1 + 32 + 1 + 8 + 1)
      wire[0] = 1
      wire.writeBigUInt64LE(amount * 1_000_000_000n, 1)
      result = failIncluded && amount === 3n ? "0x" : "0x" + wire.toString("hex")
    }
    assert.notEqual(result, undefined, method)
    await route.fulfill({json: {jsonrpc:"2.0", id, result}})
  })
  await page.getByLabel("Silt network settings").click()
  const advanced = page.getByText("Advanced", {exact:true})
  if (!(await page.locator("#silt-network-preset").isVisible())) await advanced.click()
  await page.locator("#silt-network-preset").selectOption({label: "Personal localnet"})
  await page.locator("#silt-connect").click()
  const directory = await checkDirectory(page)
  await expect(directory.getByRole("button", {name:/Observer/})).toContainText("7 SILT")
  await expect(directory.getByRole("button", {name:/Observer/})).toContainText("Excluded from total")
  await expect(directory.getByRole("button", {name:/Treasury/})).toContainText("3 SILT")
  const summary = directory.getByRole("heading", {name:"SILT portfolio free balance"}).locator("..")
  await expect(summary).toContainText("5 SILT")
  failIncluded = true
  await summary.getByRole("button", {name:"Refresh balances"}).click()
  await expect(directory.getByRole("button", {name:/Treasury/})).toContainText("Unavailable")
  await expect(summary).toContainText("Some balances are unavailable")
  await expect(summary).not.toContainText("5 SILT")
  failIncluded = false
  await summary.getByRole("button", {name:"Refresh balances"}).click()
  await expect(summary).toContainText("5 SILT")
  // Leave the overview open while a transfer changes an included account.
  funds.set("0x01" + Buffer.from(decodeAddress(included)).toString("hex"), 4n)
  await page.bringToFront()
  await expect(summary).toContainText("6 SILT", {timeout:25000})
  await expect(directory.getByRole("button", {name:/Treasury/})).toContainText("4 SILT")
  console.log("PASS the open portfolio updates its total and receiving account without a manual refresh")
  await page.setViewportSize({width: 620, height: 760})
  await expect(directory.getByRole("button", {name:/Treasury/})).toBeVisible()
  assert.ok(await page.evaluate(() => document.querySelector("#main").scrollWidth <= innerWidth))
  console.log("PASS portfolio inclusion, per-account balances, partial RPC failure, recovery and narrow dashboard")
  await directory.getByLabel("Create or import account").click()
  const wizard = () => ctx.pages().find(tab => tab.url().startsWith(origin + "/onboarding.html#/silt-account?add=1"))
  await expect.poll(() => !!wizard(), {timeout:10000}).toBe(true)
  const accountTab = wizard()
  if (previous) {
    await accountTab.getByTestId("silt-restore-pq").click()
    await accountTab.getByLabel("Account name").fill("Unfinished account draft")
    await popup.reload()
    await expect(popup.locator("#silt-portfolio")).toBeVisible()
    await expect(accountTab.getByLabel("Account name")).toHaveValue("Unfinished account draft")
    await accountTab.getByRole("button", {name:"Back", exact:true}).click()
    console.log("PASS reopening the upgraded wallet leaves the active account draft intact")
  }
  await createSigner(accountTab, "Savings")
  await expect(accountTab.getByLabel("Silt account", {exact:true}).locator("option:checked")).toHaveText("Savings")
  await page.setViewportSize({width: 1280, height: 800})
  await expect(all).toContainText("4 accounts")
  await expect(directory.getByRole("button", {name:/Savings.*Account/})).toBeVisible()

  await popup.getByRole("button", {name:"More"}).click()
  await popup.getByRole("button", {name:"Lock Wallet"}).click()
  const reopened = await ctx.newPage()
  await reopened.setViewportSize({width:400, height:600})
  await reopened.goto(origin + "/" + manifest.action.default_popup)
  await reopened.locator('input[type="password"]').fill(password)
  await reopened.getByRole("button", {name:"Unlock", exact:true}).click()
  const restored = await checkDirectory(reopened)
  await expect(restored.getByRole("list").getByRole("button")).toHaveCount(4)
  console.log("PASS new account selection, open-tab update and mixed account list after locking")
  assert.notEqual(signing, watched)
  console.log("PASS mixed account directory, switching, receiving, reload and watch-only actions in dashboard and popup")
} finally {
  await ctx?.close()
  await rm(profile, {recursive:true, force:true})
}
