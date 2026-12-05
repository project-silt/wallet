// Exercise the installed extension with public-address-only fixtures. No keys or funds are needed.
import assert from "node:assert/strict"
import { createHash, randomBytes } from "node:crypto"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { chromium, expect } from "@playwright/test"
import { encodeAddress } from "@polkadot/util-crypto"

const extension = resolve(process.argv[2] || "apps/extension/dist/chrome-mv3")
const output = process.env.SILT_AUDIT_OUTPUT
const profile = await mkdtemp(join(tmpdir(), "silt-interactions-"))
const manifest = JSON.parse(await readFile(join(extension, "manifest.json"), "utf8"))
const inventory = createHash("sha256")
  .update(await readFile(join(extension, "silt-wxt-inventory.json")))
  .digest("hex")
const names = [
  "Mining account for the primary payout and operating expenses",
  "Mining account for the secondary payout and operating expenses",
]
const addresses = names.map((name) => encodeAddress(createHash("sha256").update(name).digest(), 42))
const funds = ["1234567890123456789", "9000000000"]
const checks = []
const measurements = []
const button = (page, name) => page.getByRole("button", { name, exact: true })
let context, dashboard, popup, origin

async function check(name, test) {
  try {
    await test()
    checks.push({ name, status: "pass" })
    console.log("PASS", name)
  } catch (error) {
    const message = String(error.message)
      .replace(/\x1b\[[0-9;]*m/g, "")
      .split("\n")
      .filter(Boolean)
      .slice(0, 3)
      .join(" ")
      .slice(0, 350)
    checks.push({ name, status: "fail", message })
    console.error("FAIL", name, message)
  }
}
async function navigate(page, hash) {
  const target = new URL(page === popup ? manifest.action.default_popup : "dashboard.html", origin)
  target.hash = hash
  await page.goto(target.href)
  await page
    .locator("#silt-portfolio")
    .or(button(page, "Back to portfolio"))
    .first()
    .waitFor({ timeout: 8000 })
}
async function geometry(page, surface, state) {
  const result = await page.evaluate(() => {
    const visible = (el) => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden"
    const clip = (n) => Math.round(n * 10) / 10
    const controls = Array.from(
      document.querySelectorAll(
        "#silt-portfolio button,#silt-portfolio select,.silt-popup-navigation button, .silt-layout-nav button"
      )
    )
      .filter(visible)
      .map((el) => {
        const rect = el.getBoundingClientRect()
        return {
          name: (el.getAttribute("aria-label") || el.textContent.trim()).slice(0, 75),
          x: clip(rect.x),
          right: clip(rect.right),
          w: clip(rect.width),
          h: clip(rect.height),
        }
      })
    return {
      width: innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      mainWidth: document.querySelector("#main")?.scrollWidth,
      controls,
    }
  })
  measurements.push({ surface, state, ...result })
  if (state === "advanced") await page.locator("#silt-endpoint").scrollIntoViewIfNeeded()
  if (output)
    await page.screenshot({
      path: join(output, surface + "-" + result.width + "-" + state + ".png"),
      animations: "disabled",
    })
  const outside = result.controls.filter((c) => c.x < -1 || c.right > result.width + 1)
  assert.ok(
    result.documentWidth <= result.width + 1 &&
      (result.mainWidth ?? 0) <= result.width + 1 &&
      !outside.length,
    "Horizontal clipping at " +
      result.width +
      "px: " +
      outside.map((c) => c.name).join(", ") +
      ", document/main widths " +
      result.documentWidth +
      "/" +
      result.mainWidth
  )
}
try {
  if (output) await mkdir(output, { recursive: true })
  context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.SILT_CHROMIUM || chromium.executablePath(),
    headless: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: [
      "--disable-sync",
      "--disable-background-networking",
      "--disable-extensions-except=" + extension,
      "--load-extension=" + extension,
    ],
  })
  context.setDefaultTimeout(6000)
  const worker = context.serviceWorkers()[0] || (await context.waitForEvent("serviceworker"))
  origin = new URL(worker.url()).protocol + "//" + new URL(worker.url()).host
  // Pin the state used for screenshots and keep all node traffic inside the browser fixture.
  const genesis = "0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b"
  const block = "0x" + "35".repeat(32)
  const bondParams = Buffer.alloc(38)
  bondParams.writeBigUInt64LE(1n, 26)
  bondParams.writeUInt32LE(16, 34)
  const balances = new Map(
    names.map((name, index) => [
      "0x01" + createHash("sha256").update(name).digest("hex"),
      BigInt(funds[index]),
    ])
  )
  await context.route("https://rpc.siltnetwork.org/", async (route) => {
    const { method, params, id } = route.request().postDataJSON()
    let result
    if (method === "chain_getBlockHash") result = params[0] === 0 ? genesis : block
    if (method === "chain_getFinalizedHead") result = block
    if (method === "system_chain") result = "Silt"
    if (method === "state_getRuntimeVersion") result = { specName: "silt-pq", specVersion: 34 }
    if (method === "chain_getHeader") result = { number: "0x9730" }
    if (method === "state_getStorage") result = "0x" + bondParams.toString("hex")
    if (method === "state_getKeysPaged") result = []
    if (method === "state_call" && params[0] === "SiltApi_consensus_state") result = "0x000001"
    if (method === "state_call" && params[0] === "SiltApi_holder_query") {
      if (params[1].startsWith("0x04")) result = "0x040000"
      else if (balances.has(params[1])) {
        const wire = Buffer.alloc(1 + 24 + 1 + 1 + 32 + 1 + 8 + 1)
        wire[0] = 1
        wire.writeBigUInt64LE(balances.get(params[1]), 1)
        result = "0x" + wire.toString("hex")
      }
    }
    if (result === undefined) throw new Error("Unexpected fixture RPC " + method)
    await route.fulfill({ json: { jsonrpc: "2.0", id, result } })
  })
  dashboard =
    context.pages().find((p) => p.url().startsWith(origin + "/onboarding")) || (await context.newPage())
  await dashboard.goto(origin + "/onboarding.html")
  await dashboard.getByTestId("onboarding-get-started-button").click()
  const password = randomBytes(24).toString("hex")
  await dashboard.locator('[name="password"]').fill(password)
  await dashboard.locator('[name="passwordConfirm"]').fill(password)
  await dashboard.getByTestId("onboarding-password-confirm-button").click()
  await button(dashboard, "Watch a Silt address").click()
  await dashboard.locator("#silt-watch-name").fill(names[0])
  await dashboard.locator("#silt-watch-address").fill(addresses[0])
  await dashboard.locator("#silt-watch-save").click()
  await dashboard.getByTestId("onboarding-enter-talisman-button").click()
  await dashboard.locator("#silt-watch-only").waitFor()
  await dashboard.getByTestId("sidebar-account-list").getByRole("button", { name: "Add Account" }).click()
  await dashboard.locator("#silt-watch-add").click()
  await dashboard.locator("#silt-watch-name").fill(names[1])
  await dashboard.locator("#silt-watch-address").fill(addresses[1])
  await dashboard.locator("#silt-watch-save").click()
  await dashboard.locator("#silt-watch-only").waitFor()
  popup = await context.newPage()

  for (const [surface, page, widths] of [
    ["popup", popup, [320, 360, 400]],
    ["dashboard", dashboard, [320, 360, 1000]],
  ]) {
    for (const width of widths) {
      await page.setViewportSize({ width, height: surface === "popup" ? 600 : 800 })
      await navigate(page, "/portfolio")
      const all = page.getByRole("region", { name: "All Accounts" })
      await expect(all.getByRole("button", { name: new RegExp(names[0]) })).toContainText("1,234,567,890", {
        timeout: 15000,
      })
      await check(surface + " " + width + " / all accounts with long amounts and names", () =>
        geometry(page, surface, "all")
      )
      await all.getByRole("button", { name: new RegExp(names[0]) }).click()
      await expect(page.locator("#silt-balance")).toContainText("1,234,567,890", { timeout: 15000 })
      await check(surface + " " + width + " / individual account controls", () =>
        geometry(page, surface, "account")
      )
      await button(page, "Silt network settings").click()
      await button(page, "Advanced").click()
      await expect(page.locator("#silt-endpoint")).toBeVisible()
      await check(surface + " " + width + " / advanced form", () => geometry(page, surface, "advanced"))
    }
  }
  await check(
    "Opening the actual Chrome toolbar popup gives the wallet a usable height and width",
    async () => {
      await dashboard.bringToFront()
      await worker.evaluate(() => chrome.action.openPopup())
      const view = () =>
        dashboard.evaluate(() => {
          const win = chrome.extension.getViews({ type: "popup" })[0]
          const nav = win?.document.querySelector(".silt-popup-navigation")
          const root = win?.document.querySelector("#root")
          if (!nav || !root) return null
          const { width, height } = root.getBoundingClientRect()
          return {
            width,
            height,
            viewportWidth: win.innerWidth,
            viewportHeight: win.innerHeight,
            navBottom: nav.getBoundingClientRect().bottom,
          }
        })
      try {
        await expect.poll(view, { timeout: 5000 }).not.toBeNull()
        const size = await view()
        measurements.push({ surface: "native toolbar", state: "initial", ...size })
        assert.ok(
          size.width >= 320 && size.height >= 320,
          "Native toolbar popup collapsed: " + JSON.stringify(size)
        )
        assert.ok(Math.abs(size.width - Math.min(400, size.viewportWidth)) <= 1)
        assert.ok(Math.abs(size.height - Math.min(600, size.viewportHeight)) <= 1)
        assert.ok(size.navBottom <= size.viewportHeight + 1)
      } finally {
        await dashboard.evaluate(() => chrome.extension.getViews({ type: "popup" })[0]?.close())
      }
    }
  )
  await popup.setViewportSize({ width: 400, height: 600 })
  await navigate(popup, "/portfolio?account=" + addresses[1] + "&silt=receive")
  await expect(popup.locator("#silt-address")).toHaveText(addresses[1])
  await check("Back from Manage Accounts returns to the same receiving address", async () => {
    await button(popup, "More").click()
    await button(popup, "Manage Accounts").click()
    await button(popup, "Back to portfolio").click()
    await expect(popup.locator("#silt-address")).toHaveText(addresses[1], { timeout: 2500 })
  })
  await check("Browser Back returns from Manage Accounts to the selected Receive page", async () => {
    await navigate(popup, "/portfolio?account=" + addresses[1] + "&silt=receive")
    await button(popup, "More").click()
    await button(popup, "Manage Accounts").click()
    await expect(button(popup, "Back to portfolio")).toBeVisible()
    await popup.goBack()
    await expect(popup.locator("#silt-address")).toHaveText(addresses[1])
  })
  await check("A direct Manage Accounts link returns to the portfolio", async () => {
    await navigate(popup, "/manage-accounts")
    await button(popup, "Back to portfolio").click()
    await expect(popup.getByRole("region", { name: "All Accounts" })).toBeVisible()
  })
  await check("Keyboard opens More, reaches menu controls and Escape returns focus", async () => {
    await popup.bringToFront()
    const more = button(popup, "More")
    await more.focus()
    await popup.keyboard.press("Enter")
    const close = button(popup, "Close menu")
    try {
      await expect(close).toBeVisible()
      await expect(close).toBeFocused({ timeout: 1500 })
      await popup.keyboard.press("Shift+Tab")
      const version = popup
        .getByRole("dialog", { name: "Wallet menu" })
        .getByRole("button", { name: /^v[0-9]/ })
      await expect(version).toBeFocused()
      await popup.keyboard.press("Shift+Tab")
      await expect(button(popup, "Lock Wallet")).toBeFocused()
      await popup.keyboard.press("Tab")
      await expect(version).toBeFocused()
      await popup.keyboard.press("Tab")
      await expect(close).toBeFocused()
      await popup.keyboard.press("Tab")
      await expect(button(popup, "Add Account")).toBeFocused()
      await popup.keyboard.press("Escape")
      await expect(close).toBeHidden({ timeout: 1500 })
      await expect(more).toBeFocused()
    } finally {
      if (await close.isVisible()) await close.click()
    }
  })
  await dashboard.setViewportSize({ width: 1280, height: 800 })
  await navigate(dashboard, "/portfolio")
  await check(
    "Repeated Add Account from popup and dashboard focuses one tab and preserves a draft",
    async () => {
      const isWizard = (page) => page.url().startsWith(origin + "/onboarding.html#/silt-account?add=1")
      await Promise.all([
        button(dashboard, "Create or import account").click(),
        button(popup, "Create or import account").click(),
      ])
      await expect
        .poll(() => context.pages().filter(isWizard).length, {
          timeout: 5000,
          message: "Focus or create the account wizard",
        })
        .toBeGreaterThan(0)
      const draft = context.pages().find(isWizard)
      try {
        await expect(draft.getByTestId("silt-restore-pq")).toBeVisible()
        await draft.getByTestId("silt-restore-pq").click()
        await draft.getByLabel("Account name").fill("Draft in progress")
        // Observe tab creation bounds only after the browser has had time to activate the requested tab.
        await dashboard.bringToFront()
        await button(dashboard, "Create or import account").click()
        await expect
          .poll(
            async () => {
              const tabs = await dashboard.evaluate(() =>
                chrome.tabs.query({ active: true, currentWindow: true })
              )
              const draftId = await draft.evaluate(async () => (await chrome.tabs.getCurrent())?.id)
              return tabs.some((tab) => tab.id === draftId)
            },
            { timeout: 3000 }
          )
          .toBe(true)
        assert.equal(context.pages().filter(isWizard).length, 1, "Added two tabs for one account draft")
        await expect(draft.getByLabel("Account name")).toHaveValue("Draft in progress")
      } finally {
        await Promise.all(
          context
            .pages()
            .filter(isWizard)
            .map((page) => page.close())
        )
      }

      await navigate(popup, "/portfolio?account=" + addresses[1] + "&silt=receive")
      await button(popup, "More").click()
      await button(popup, "Add Account").click()
      await expect
        .poll(() => context.pages().filter(isWizard).length, {
          timeout: 5000,
          message: "Reopen a closed wizard from More",
        })
        .toBe(1)
      const fresh = context.pages().find(isWizard)
      await expect(fresh.getByTestId("silt-create-account")).toBeVisible()
      await fresh.close()
    }
  )
  await check(
    "A deleted folder is unavailable in another window until the user returns to the portfolio",
    async () => {
      const folderName = "Payout reports"
      await dashboard.goto(origin + "/dashboard.html#/settings/accounts")
      await button(dashboard, "Add Folder").click()
      await dashboard.getByPlaceholder("Choose a name").fill(folderName)
      await dashboard.getByRole("checkbox", { name: /followed only/ }).check()
      await button(dashboard, "Save").click()
      const title = dashboard.getByText(folderName, { exact: true })
      await expect(title).toBeVisible()
      const id = await title.evaluate((el) => el.closest("div.cursor-grab[id]")?.id)
      assert.match(id, /^[0-9a-f-]{36}$/)
      await navigate(popup, "/portfolio?folder=" + id)
      await expect(popup.getByRole("region", { name: folderName })).toBeVisible()
      await dashboard.goto(origin + "/dashboard.html#/settings/accounts")
      await button(dashboard, "Actions for " + folderName).click()
      await dashboard.getByText("Delete", { exact: true }).click()
      await button(dashboard, "Delete").click()
      await expect(button(dashboard, "Actions for " + folderName)).toBeHidden()
      await expect(popup.getByRole("heading", { name: "Folder unavailable" })).toBeVisible({ timeout: 3000 })
      await button(popup, "View portfolio").click()
      await expect(popup.getByRole("region", { name: "All Accounts" })).toBeVisible()
    }
  )
  await navigate(popup, "/portfolio?account=" + addresses[1] + "&silt=receive")
  await expect(popup.locator("#silt-address")).toHaveText(addresses[1])
  await dashboard.goto(origin + "/dashboard.html#/settings/accounts")
  await button(dashboard, "Actions for " + names[1]).click()
  await dashboard.getByText("Remove account", { exact: true }).click()
  await button(dashboard, "Remove").click()
  await expect(button(dashboard, "Actions for " + names[1])).toBeHidden()
  await check("Removing the open account cannot substitute a different Receive address", async () => {
    await expect(popup.getByRole("heading", { name: "Account unavailable" })).toBeVisible({ timeout: 3000 })
    await expect(popup.locator("#silt-address")).toHaveCount(0)
    await expect(button(popup, "Copy to clipboard")).toHaveCount(0)
  })
  await check(
    "Reopening a deleted Receive bookmark explains the missing account and offers recovery",
    async () => {
      await popup.reload()
      await expect(popup.getByRole("heading", { name: "Account unavailable" })).toBeVisible({ timeout: 3000 })
      await expect(popup.locator("#silt-address")).toHaveCount(0)
      await button(popup, "View portfolio").click()
      await expect(popup.getByRole("combobox", { name: "Silt account" })).toHaveValue(addresses[0])
    }
  )
  await check("Identically named accounts remain distinguishable in the account picker", async () => {
    await button(dashboard, "Add Account").first().click()
    await dashboard.locator("#silt-watch-add").click()
    await dashboard.locator("#silt-watch-name").fill(names[0])
    await dashboard.locator("#silt-watch-address").fill(addresses[1])
    await dashboard.locator("#silt-watch-save").click()
    await expect(dashboard.locator("#silt-watch-only")).toBeVisible()
    const picker = dashboard.getByRole("combobox", { name: "Silt account" })
    const labels = await picker
      .locator("option")
      .evaluateAll((nodes) => nodes.filter((n) => n.value).map((n) => n.textContent))
    assert.equal(new Set(labels).size, 2, "Both options have the same visible name")
    for (const address of addresses) {
      const label = await picker
        .locator("option")
        .evaluateAll((nodes, value) => nodes.find((n) => n.value === value)?.textContent, address)
      assert.ok(
        label?.includes(names[0]) && label?.includes(address.slice(-4)),
        "Missing account name or address suffix"
      )
      await picker.selectOption(address)
      await button(dashboard, "Receive").click()
      await expect(dashboard.locator("#silt-address")).toHaveText(address)
    }
  })
  console.log(checks.length + " edge checks, " + checks.filter((c) => c.status === "fail").length + " failed")
  if (checks.some((c) => c.status === "fail")) process.exitCode = 1
} finally {
  if (output)
    await writeFile(
      join(output, "edge-audit.json"),
      JSON.stringify(
        { version: manifest.version, inventorySha256: inventory, checks, measurements },
        null,
        2
      ) + "\n"
    )
  await context?.close()
  await rm(profile, { recursive: true, force: true })
}
