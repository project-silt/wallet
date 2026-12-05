// Localnet acceptance for the installed Chromium extension. Recovery material is
// ephemeral and is never included in receipts, console output, or screenshots.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { cp, mkdtemp, mkdir, rm, writeFile, readFile } from "node:fs/promises"
import { createHash, randomBytes } from "node:crypto"
import { join, resolve, dirname } from "node:path"
import { tmpdir } from "node:os"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { chromium, expect } from "@playwright/test"
import { checkPortfolio } from "./silt-portfolio.mjs"
import { checkNetworkRace } from "./silt-network-race.mjs"

const walletRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const root = process.env.SILT_CHAIN_ROOT || resolve(walletRoot, "../..")
const extension = resolve(process.env.SILT_EXTENSION || join(root, "dist/silt-wallet"))
const manifest = JSON.parse(await readFile(join(extension, "manifest.json"), "utf8"))
const inventoryPath = join(extension, "silt-wxt-inventory.json")
const hashFile = async (path) => createHash("sha256").update(await readFile(path)).digest("hex")
const inventoryHash = await hashFile(inventoryPath)
const inventory = JSON.parse(await readFile(inventoryPath, "utf8"))
for (const [name, digest] of Object.entries(inventory.files)) {
  assert.equal(await hashFile(join(extension, name)), digest, "Build integrity check for " + name)
}
assert.equal(manifest.name, "Silt Wallet")
assert.equal(manifest.background.service_worker, "background.js")
const browser = process.env.SILT_CHROMIUM
if (!browser) throw new Error("Set SILT_CHROMIUM to a Chromium browser executable.")
const screenshots = process.env.SILT_WALLET_SCREENSHOTS
if (screenshots) await mkdir(screenshots, { recursive: true })
const result = {}
const resources = []
const pass = () => randomBytes(24).toString("base64url")
const profiles = await mkdtemp(join(tmpdir(), "silt-wxt-wallet-browser-"))
const timeout = 30_000

async function installed(profile, installation=extension) {
  const ctx = await chromium.launchPersistentContext(join(profiles, profile), {
    executablePath: browser,
    headless: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: [
      "--disable-extensions-except=" + installation,
      "--load-extension=" + installation,
      "--disable-background-networking",
      "--disable-sync",
      "--headless=new",
    ],
    viewport: { width: 1200, height: 820 },
  })
  resources.push(ctx)
  ctx.setDefaultTimeout(timeout)
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker", { timeout }))
  const origin = new URL(worker.url()).origin.replace(
    /^null$/,
    worker.url().split("/").slice(0, 3).join("/")
  )
  return {
    ctx,
    origin,
    async open(path, width) {
      const page = await ctx.newPage()
      if (width) await page.setViewportSize({ width, height: 650 })
      await page.goto(origin + "/" + path)
      return page
    },
  }
}

async function shot(page, name) {
  if (!screenshots) return
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(650) // let the upstream page transition finish for the still image
  await page.screenshot({ path: join(screenshots, name + ".png"), animations: "disabled" })
}
async function passwordStep(session, password, images = false) {
  await expect
    .poll(
      () =>
        session.ctx.pages().some((p) => p.url().startsWith(session.origin + "/onboarding.html")),
      { timeout }
    )
    .toBe(true)
  const page = session.ctx
    .pages()
    .find((p) => p.url().startsWith(session.origin + "/onboarding.html"))
  const start = page.getByTestId("onboarding-get-started-button")
  await expect(start).toBeVisible()
  if (images) await shot(page, "welcome")
  await start.click()
  const first = page.locator('input[name="password"]'),
    confirm = page.locator('input[name="passwordConfirm"]')
  await expect(confirm).toBeVisible()
  if (images) await shot(page, "password")
  await first.fill(password)
  await confirm.fill(password + "x")
  await expect(page.getByTestId("onboarding-password-confirm-button")).toBeDisabled()
  await confirm.fill(password)
  await page.getByTestId("onboarding-password-confirm-button").click()
  await expect(page.getByTestId("silt-create-account")).toBeVisible()
  return page
}
async function finish(page, session) {
  await page.getByTestId("onboarding-enter-talisman-button").click()
  await expect
    .poll(() => session.ctx.pages().some((p) => p.url().includes("/dashboard.html")), { timeout })
    .toBe(true)
  return session.ctx.pages().find((p) => p.url().includes("/dashboard.html"))
}
async function readAddress(page) {
  await page.locator("#silt-receive").click()
  const address = (await page.locator("#silt-address").innerText()).trim()
  assert.match(address, /^5[1-9A-HJ-NP-Za-km-z]{46,49}$/)
  return address
}
async function connect(session, config) {
  const page = await session.open("dashboard.html#/portfolio")
  await page.locator("#silt-network").click()
  if (!(await page.locator("#silt-endpoint").isVisible())) await page.getByText("Advanced", {exact:true}).click()
  await page.locator("#silt-endpoint").fill(config.endpoint)
  await page.locator("#silt-genesis").fill(config.genesis)
  await page.locator("#silt-connect").click()
  await expect(page.locator("#silt-connect")).toHaveCount(0)
  return page
}
async function transfer(page, recipient, amount, ticker = "SILT") {
  await page.locator("#silt-send").click()
  await page.locator("#silt-ticker").selectOption(ticker)
  await page.locator("#silt-to").fill(recipient)
  await page.locator("#silt-amount").fill(amount)
  await page.locator("#silt-review").click()
}
async function sign(page, password) {
  await page.locator("#silt-password").fill(password)
  await page.locator("#silt-confirm").click()
}
async function startFixture(wallet) {
  const child = spawn(
    "python3",
    [join(root, "substrate/localnet/sdk_full_wallet.py"), "--wallet", resolve(wallet)],
    { stdio: ["pipe", "pipe", "inherit"] }
  )
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const done = once(child, "close")
  const next = async () => {
    const { value, done } = await lines.next()
    if (done) throw new Error("Localnet fixture stopped.")
    return JSON.parse(value)
  }
  return {
    config: await next(),
    async request(op, address) {
      child.stdin.write(JSON.stringify({ op, address }) + "\n")
      return next()
    },
    async close() {
      child.stdin.end('{"op":"close"}\n')
      await done
    },
  }
}

let fixture
try {
  const first = await installed("create"),
    password = pass()
  let page = await passwordStep(first, password, true)
  await expect(page.getByText("Silt accounts use quantum-resistant ML-DSA-65 signatures.", { exact: false })).toBeVisible()
  await page.getByTestId("silt-create-account").click()
  await expect(page.getByTestId("silt-verify-backup")).toBeDisabled()
  const reveal = page.getByTestId("silt-recovery-words")
  await reveal.locator("button").first().click()
  const words = await reveal.locator("span.notranslate").allTextContents()
  assert.equal(words.length, 24)
  await page.getByTestId("silt-verify-backup").click()
  const index = Number(await page.getByTestId("silt-verify-index").innerText()) - 1
  await page.getByTestId("silt-verify-word").fill("incorrect-fixture-word")
  await page.getByTestId("silt-save-account").click()
  await expect(page.getByRole("alert")).toBeVisible()
  await page.getByTestId("silt-verify-word").fill(words[index])
  await page.getByTestId("silt-save-account").click()
  page = await finish(page, first)
  const address = await readAddress(page)
  await expect(page.getByText("Signed with quantum-resistant ML-DSA-65.", { exact: true })).toBeVisible()
  result.creation = {
    default: "ML-DSA-65",
    words: words.length,
    backupChallenge: true,
    passwordConfirmation: true,
    address,
  }
  console.log("Created and backed up a new Silt account using the installed wallet.")
  const watcher = await installed("first-watch")
  const watchPassword = pass()
  const startWatch = await passwordStep(watcher, watchPassword)
  await expect(startWatch.getByRole("button", { name: "Watch a Silt address" })).toBeVisible()
  await startWatch.getByTestId("silt-restore-file").click()
  await expect(startWatch.getByRole("button", { name: "Choose backup file" })).toBeVisible()
  await startWatch.getByRole("button", { name: "Watch a Silt address" }).click()
  await expect(startWatch.getByTestId("silt-recovery-words")).toHaveCount(0)
  const addWatch = startWatch.getByRole("button", { name: "Watch address" })
  await expect(addWatch).toBeDisabled()
  await startWatch.getByLabel("Public receiving address").fill("bad-address")
  await addWatch.click()
  await expect(startWatch.getByRole("alert")).toContainText("valid Silt receiving address")
  await startWatch.getByLabel("Public receiving address").fill(address)
  await addWatch.click()
  const watchDashboard = await finish(startWatch, watcher)
  await expect(watchDashboard.locator("#silt-watch-only")).toBeVisible()
  await expect(watchDashboard.locator("#silt-send")).toBeDisabled()
  assert.equal(await readAddress(watchDashboard), address)
  const keyringSummary = await watchDashboard.evaluate(async () => {
    const { keyring } = await chrome.storage.local.get("keyring")
    return {
      accounts: keyring.accounts.map(({ type, silt }) => ({ type, silt })),
      phrases: keyring.mnemonics.length,
    }
  })
  assert.deepEqual(keyringSummary, { accounts: [{ type: "watch-only", silt: true }], phrases: 0 })
  const watcherPopup = await watcher.open(manifest.action.default_popup, 400)
  await watcherPopup.getByText("More", { exact: true }).click()
  await watcherPopup.getByText("Lock Wallet", { exact: true }).click()
  await watcher.ctx.close()
  const reopenedWatcher = await installed("first-watch")
  const unlockedWatch = await reopenedWatcher.open(manifest.action.default_popup, 400)
  await unlockedWatch.locator('input[type="password"]').fill(watchPassword)
  await unlockedWatch.getByRole("button", { name: "Unlock", exact: true }).click()
  await expect(unlockedWatch.locator("#silt-watch-only")).toBeVisible()
  assert.equal(await readAddress(unlockedWatch), address)
  await reopenedWatcher.ctx.close()
  result.firstRunWatch = { publicAddressOnly: true, signingDisabled: true, survivedLockAndReopen: true }
  const second = await installed("restore"),
    restoredPassword = pass()
  const restore = await passwordStep(second, restoredPassword)
  await restore.getByTestId("silt-restore-pq").click()
  const phraseField = restore.getByTestId("silt-import-phrase")
  const restoreButton = restore.getByTestId("silt-save-account")
  const phraseError = restore.locator("#silt-account-error")
  async function rejectPhrase(entries, message) {
    // Use a bounded equality result so an unexpected error cannot echo phrase content in a test log.
    await phraseField.fill(entries.join(" "))
    await restoreButton.click()
    await expect(restore.getByRole("alert").filter({ hasText: /recovery|word|Unknown letter/i })).toBeVisible()
    assert.equal(await phraseError.textContent({timeout: 1000}).then(text => text === message).catch(() => false), true,
      "Restore should display only the short validation message")
    await expect(restoreButton).toBeEnabled()
  }
  const misspelled = [...words]
  misspelled[6] = "duc"
  await rejectPhrase(misspelled, "Word 7 is misspelled or unrecognized. Check your backup.")
  await rejectPhrase(words.slice(0, 23), "Enter all 24 recovery words. You entered 23.")
  await rejectPhrase(Array(24).fill("abandon"),
    "These 24 words do not match the recovery phrase checksum. Check the spelling and order.")
  await phraseField.fill("  " + words.map(word => word.toUpperCase()).join(" \n ") + "  ")
  await expect(phraseError).toHaveCount(0)
  await restoreButton.click()
  const restored = await finish(restore, second)
  assert.equal(await readAddress(restored), address)
  result.recoveredInSecondProfile = true
  result.recoveryErrors = { missingWord: true, misspelling: true, invalidChecksum: true }
  await second.ctx.close()

  let popup = await first.open(manifest.action.default_popup, 400)
  await expect(popup.locator("#silt-portfolio")).toBeVisible()
  await shot(popup, "popup")
  await popup.getByText("More", { exact: true }).click()
  await popup.getByText("Lock Wallet", { exact: true }).click()
  // Talisman closes the toolbar popup as part of its lock action. Reopen it.
  popup = await first.open(manifest.action.default_popup, 400)
  const unlock = popup.getByRole("button", { name: "Unlock", exact: true })
  await expect(unlock).toBeVisible()
  await popup.locator('input[type="password"]').fill("wrong-" + password)
  await unlock.click()
  await expect(popup.getByText("Wallet access denied", { exact: true })).toBeVisible()
  await expect(popup.locator("#silt-portfolio")).toHaveCount(0)
  await expect(unlock).toBeVisible()
  await popup.locator('input[type="password"]').fill(password)
  await unlock.click()
  await expect(popup.locator("#silt-portfolio")).toBeVisible({ timeout })
  result.lock = { wrongPasswordDenied: true, correctPasswordOpenedPortfolio: true }
  console.log("Recovery matched the original address. Lock and unlock passed.")

  const legacy = await installed("compatibility"), legacyPassword = pass()
  const importPage = await passwordStep(legacy, legacyPassword)
  await expect(importPage.getByTestId("silt-restore-sr25519")).toHaveCount(0)
  await importPage.getByTestId("silt-restore-file").click()
  const restoreFile = importPage.getByTestId("silt-save-account")
  const picker = importPage.getByRole("button", { name: "Choose backup file" })
  await expect(restoreFile).toBeDisabled()
  await expect(importPage.getByText("No file selected")).toBeVisible()
  await picker.focus()
  const chooseFile = importPage.waitForEvent("filechooser")
  await picker.press("Enter")
  await (await chooseFile).setFiles({ name: "wallet.key", mimeType: "application/octet-stream", buffer: Buffer.from("test-only") })
  await expect(importPage.getByRole("alert")).toContainText("encrypted JSON backup")
  await expect(importPage.getByRole("status").filter({ hasText: "wallet.key" })).toBeVisible()
  await expect(importPage.getByRole("button", { name: "Change backup file" })).toBeVisible()
  await expect(importPage.getByLabel("Backup password")).toHaveAccessibleDescription("Enter the password you chose when you exported this backup.")
  await importPage.getByLabel("Backup password").fill("disposable test password")
  await expect(restoreFile).toBeDisabled()
  await importPage.getByTestId("silt-import-file").setInputFiles(join(walletRoot,"playwright/historical-dev-alice.json"))
  await expect(importPage.getByRole("alert")).toContainText("Historical sr25519 backup")
  await expect(restoreFile).toBeDisabled()
  const exportPage = await first.open("dashboard.html#/settings/accounts")
  await exportPage.locator("[data-no-dnd] button").first().click()
  await exportPage.getByText("Export encrypted backup", { exact: true }).click()
  await exportPage.getByPlaceholder("Enter password", { exact: true }).fill(password)
  await exportPage.getByRole("button", { name: "Submit", exact: true }).click()
  const exportPassword = pass()
  await exportPage.getByPlaceholder("Enter New Password", { exact: true }).fill(exportPassword)
  await exportPage.getByPlaceholder("Confirm New Password", { exact: true }).fill(exportPassword)
  const downloading = exportPage.waitForEvent("download")
  await exportPage.getByRole("button", { name: "Export", exact: true }).click()
  const download = await downloading
  const exportPath = join(profiles, download.suggestedFilename())
  await download.saveAs(exportPath)
  await exportPage.close()
  const importing = await installed("restore-encrypted")
  const backupPage = await passwordStep(importing, pass())
  await backupPage.getByTestId("silt-restore-file").click()
  await backupPage.getByTestId("silt-import-file").setInputFiles(exportPath)
  await expect(backupPage.getByRole("status").filter({ hasText: download.suggestedFilename() })).toBeVisible()
  const confirmRestore = backupPage.getByTestId("silt-save-account")
  await expect(confirmRestore).toBeDisabled()
  await backupPage.getByLabel("Backup password").fill("incorrect-original-password")
  await confirmRestore.click()
  await expect(backupPage.getByRole("alert")).toBeVisible()
  await backupPage.getByLabel("Backup password").fill(exportPassword)
  await confirmRestore.click()
  assert.equal(await readAddress(await finish(backupPage, importing)), address)
  await importing.ctx.close()
  result.encryptedBackup = { keyboardPicker: true, replacement: true, invalidFileRejected: true, wrongPasswordRejected: true, restoredOriginalAddress: true }
  await importPage.getByRole("button",{name:"Back",exact:true}).click()
  await importPage.getByTestId("silt-create-account").click()
  await importPage.getByTestId("silt-recovery-words").locator("button").first().click()
  const fresh = await importPage.getByTestId("silt-recovery-words").locator("span.notranslate").allTextContents()
  await importPage.getByTestId("silt-verify-backup").click()
  const challenge = Number(await importPage.getByTestId("silt-verify-index").innerText()) - 1
  await importPage.getByTestId("silt-verify-word").fill(fresh[challenge])
  await importPage.getByTestId("silt-save-account").click()
  const compatibilityAccount = await readAddress(await finish(importPage,legacy))
  result.accountPolicy = { classicalImportAbsent:true, historicalBackupRefused:true, signingScheme:"ML-DSA-65" }

  if (process.env.SILT_PREVIOUS_EXTENSION) {
    // Use one installation path and profile so the extension ID and ciphertext survive the update.
    const installation = join(profiles,"upgrade-installation")
    await cp(resolve(process.env.SILT_PREVIOUS_EXTENSION),installation,{recursive:true})
    let session = await installed("historical-upgrade",installation)
    const pin = pass(), old = await passwordStep(session,pin)
    await old.getByTestId("silt-restore-sr25519").click()
    await old.getByTestId("silt-import-phrase").fill("bottom drive obey lake curtain smoke basket hold race lonely fit walk")
    await old.getByPlaceholder("//Account").fill("//Alice")
    await old.getByTestId("silt-save-account").click()
    const original = await readAddress(await finish(old,session))
    await session.ctx.close()
    await rm(installation,{recursive:true})
    await cp(extension,installation,{recursive:true})
    session = await installed("historical-upgrade",installation)
    const upgraded = await session.open(manifest.action.default_popup, 400)
    const unlock = upgraded.getByRole("button",{name:"Unlock",exact:true})
    await unlock.or(upgraded.locator("#silt-watch-only")).first().waitFor({state:"visible",timeout})
    if (await unlock.isVisible()) {
      await upgraded.locator('input[type=password]').fill(pin)
      await unlock.click()
    }
    await expect(upgraded.locator("#silt-watch-only")).toHaveText("Historical · read only",{timeout})
    await expect(upgraded.locator("#silt-send")).toBeDisabled()
    await upgraded.locator("#silt-receive").click()
    await expect(upgraded.getByText("Historical address",{exact:true})).toBeVisible()
    await expect(upgraded.locator("#silt-address")).toHaveText(original)
    result.historicalUpgrade = {addressPreserved:true,signingDisabled:true,depositGuidanceRemoved:true}
    await session.ctx.close()
  }

  if (process.env.SILT_WALLET_BIN) {
    fixture = await startFixture(process.env.SILT_WALLET_BIN)
    const { genesis, recipient, specVersion, specName } = fixture.config
    if (!process.env.SILT_WALLET_TEST_IMAGE || specVersion >= 32) {
      assert.equal(specName, "silt-pq")
      assert.ok([32, 33].includes(specVersion), "unrecognized quantum-account runtime")
    }
    result.runtime = { specName, specVersion }
    page = await connect(first, fixture.config)
    await fixture.request("fund", address)
    await page.reload()
    await expect(page.locator("#silt-ticker")).toBeVisible()
    await shot(page, "dashboard")
    const fundedPopup = await first.open(manifest.action.default_popup, 400)
    await expect(fundedPopup.locator("#silt-ticker")).toBeVisible()
    await shot(fundedPopup, "popup")
    await fundedPopup.close()
    await transfer(page, recipient, "0.099")
    await sign(page, password)
    await expect
      .poll(async () => (await fixture.request("balance", recipient)).free, { timeout: 60000 })
      .toBe(99000000)
    const sender = await fixture.request("balance", address)
    assert.equal(sender.free, 0)
    assert.equal(sender.nonce, 1)
    result.transfer = { genesis, recipientCredit: 99000000, senderAfter: sender }
    console.log("The localnet finalized the signed ML-DSA transfer.")

    const funded = await fixture.request("alpha", address)
    await page.reload()
    await transfer(page, recipient, "0.000000001", "GAMMA")
    await expect(page.locator("#silt-error")).toContainText("funded bids")
    await expect(page.locator("#silt-confirm")).toHaveCount(0)
    const rejected = await fixture.request("balance", address)
    for (const key of ["free", "alpha", "nonce"]) assert.equal(rejected[key], funded[key])
    await fixture.request("bid", address)
    await page.reload()
    await transfer(page, recipient, "0.000000001", "GAMMA")
    await expect(page.getByText(/0\.01 GAMMA maximum/)).toBeVisible()
    await sign(page, password)
    await expect
      .poll(async () => (await fixture.request("balance", recipient)).alpha, { timeout: 60000 })
      .toBe(1)
    const swept = await fixture.request("balance", address)
    assert.equal(swept.free, 0)
    assert.equal(swept.alpha, 90_000_000)
    assert.equal(swept.nonce, 2)
    result.alphaFees = {
      emptyBookBlockedBeforeSigning: true,
      before: funded,
      afterRefusal: rejected,
      afterFundedBid: swept,
      recipientGrains: 1,
    }
    console.log(
      "The wallet declined an empty book, then a funded bid covered the fee for a one-grain transfer."
    )
    result.portfolio = await checkPortfolio(page, fixture, address, password)
  }
  const privateNetwork = process.env.SILT_OBSERVER_MANIFEST
    ? JSON.parse(await readFile(process.env.SILT_OBSERVER_MANIFEST, "utf8")) : null
  const watchAddress = privateNetwork?.nodes.v1.address || fixture?.config.recipient || address
  const watched = await legacy.open("dashboard.html#/accounts/add")
  await watched.locator("#silt-watch-add").click()
  await watched.locator("#silt-watch-name").fill("Watched localnet recipient")
  await watched.locator("#silt-watch-address").fill(watchAddress)
  await watched.locator("#silt-watch-save").click()
  await expect(watched.locator("#silt-watch-only")).toBeVisible()
  await expect(watched.locator("#silt-send")).toBeDisabled()
  assert.equal(await readAddress(watched), watchAddress)
  await expect(watched.locator("#silt-confirm")).toHaveCount(0)
  result.watchOnly = { receivedAddress: watchAddress }
  if (privateNetwork) {
    const active = () => watched.evaluate(async () => (await chrome.storage.local.get("silt:network"))["silt:network"])
    const preset = async (name) => {
      await watched.locator("#silt-network").click()
      if (!(await watched.locator("#silt-network-preset").isVisible())) await watched.getByText("Advanced", {exact:true}).click()
      await watched.locator("#silt-network-preset").selectOption({ label: name })
    }
    const submitNetwork = () => watched.locator("#silt-connect").click()
    await preset("Private testnet")
    await watched.locator("#silt-genesis").fill(privateNetwork.genesis)
    await submitNetwork()
    await expect(watched.getByText(/Finalized · Block/)).toBeVisible()
    const selected = await active()
    assert.equal(selected.genesis, privateNetwork.genesis)
    assert.equal(selected.endpoint, new URL(privateNetwork.endpoint).href)
    await preset("Personal localnet")
    await watched.locator("#silt-genesis").fill(privateNetwork.genesis)
    await submitNetwork()
    await expect(watched.getByRole("alert").filter({ hasText: "Genesis mismatch" })).toBeVisible()
    assert.deepEqual(await active(), selected)
    await watched.locator("#silt-genesis").fill("")
    await submitNetwork()
    await expect(watched.locator("#silt-connect")).toHaveCount(0)
    const personal = await active()
    assert.notEqual(personal.genesis, selected.genesis)
    await preset("Private testnet")
    await submitNetwork()
    await expect(watched.getByText(/Finalized · Block/)).toBeVisible()
    assert.deepEqual(await active(), selected)
    result.privateTestnet = { selected, personal, rejectedWrongGenesis: true, restoredSavedPin: true }
    const changeNetwork = async (name) => {
      await preset(name)
      await submitNetwork()
      await expect(watched.locator("#silt-connect")).toHaveCount(0)
    }
    result.networkSwitchInFlight = await checkNetworkRace({
      session: legacy, network: privateNetwork, account: compatibilityAccount, recipient: watchAddress, changeNetwork,
    })
    await changeNetwork("Private testnet")
    await expect(watched.getByText(/Silt Private Testnet · Finalized/)).toBeVisible()
    if (process.env.SILT_CHECK_PUBLIC_PROFILE) {
      // Reserved test hostname. Relay read-only RPC inside the test harness.
      const endpoint = "https://rpc.example.invalid/silt"
      let wrongGenesis = true
      await watched.route(endpoint, async (route) => {
        const payload = route.request().postDataJSON()
        const allowed = /^(chain_get|state_get|system_chain$|state_call$)/
        assert.ok(allowed.test(payload.method), "Only read-only wallet RPC is expected")
        if (wrongGenesis && payload.method === "chain_getBlockHash" && payload.params[0] === 0) {
          await route.fulfill({json: {id: payload.id, jsonrpc: "2.0", result: "0x" + "0".repeat(64)}})
          return
        }
        const rpc = await fetch(privateNetwork.endpoint, {
          method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload),
        })
        assert.equal(rpc.status, 200)
        await route.fulfill({json: await rpc.json()})
      })
      await watched.locator("#silt-network").click()
      await watched.locator("#silt-use-mainnet").click()
      await expect(watched.getByText(/Genesis mismatch/)).toBeVisible()
      assert.deepEqual(await active(), selected)
      wrongGenesis = false
      await watched.locator("#silt-use-mainnet").click()
      await expect(watched.getByText(/Finalized · Block/)).toBeVisible()
      assert.deepEqual(await active(), {endpoint, genesis: privateNetwork.genesis})
      result.testPublicProfile = {endpoint, localRpcRelay: true, correctGenesisAccepted: true, wrongGenesisRejected: true}
    }
  }
  if (process.env.SILT_GAMMA_REPORT) {
    const demo = JSON.parse(await readFile(process.env.SILT_GAMMA_REPORT, "utf8"))
    assert.equal(privateNetwork?.genesis, demo.genesis)
    await watched.locator("#silt-markets").click()
    await watched.locator("#silt-ticker").selectOption("GAMMA")
    const depth = {}
    for (const side of ["Bids", "Asks"]) {
      const section = watched.locator("section").filter({ has: watched.getByRole("heading", { name: side, exact: true }) }).last()
      const expected = demo.market.restingOrders[side.toLowerCase()].map((order) => [
        String(order.price / demo.market.lotSizeGrains),
        String(order.remaining / 1e9),
      ])
      const rows = section.locator("tbody tr")
      await expect(rows).toHaveCount(expected.length)
      depth[side] = await Promise.all((await rows.all()).map((row) => row.locator("td").allTextContents()))
      assert.deepEqual(depth[side], expected)
    }
    result.privateGammaMarket = { genesis: demo.genesis, depth }
    await shot(watched, "private-gamma-market")
  }
  result.manifestSha256 = createHash("sha256")
    .update(await readFile(join(extension, "manifest.json")))
    .digest("hex")
  assert.equal(await hashFile(inventoryPath), inventoryHash, "Installed files changed during test")
  result.inventorySha256 = inventoryHash
  console.log(JSON.stringify(result, null, 2))
  if (process.env.SILT_WALLET_RECEIPT)
    await writeFile(process.env.SILT_WALLET_RECEIPT, JSON.stringify(result, null, 2) + "\n", {
      flag: "wx",
    })
} finally {
  for (const ctx of resources.reverse()) await ctx.close().catch(() => {})
  if (fixture) await fixture.close()
  await rm(profiles, { recursive: true, force: true })
}
