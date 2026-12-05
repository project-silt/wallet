// Independent interaction audit of an unpacked mainnet extension. No real wallet is used.
// SILT_AUDIT_OUTPUT optionally names a directory for a JSON receipt and portfolio screenshots.
// SILT_PUBLIC_TRANSFER_ID enables comparison with a public direct transfer on the recipient’s first history page.
import assert from "node:assert/strict"
import { randomBytes, createHash } from "node:crypto"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { chromium, expect as pwExpect } from "@playwright/test"
import { encodeAddress } from "@polkadot/util-crypto"

const extension = resolve(process.argv[2] || "apps/extension/dist/chrome-mv3")
const manifest = JSON.parse(await readFile(join(extension, "manifest.json"), "utf8"))
const build = createHash("sha256").update(await readFile(join(extension, "silt-wxt-inventory.json"))).digest("hex")
const output = process.env.SILT_AUDIT_OUTPUT
const expect = pwExpect.configure({ timeout: 3500 })
const profile = await mkdtemp(join(tmpdir(), "silt-click-audit-"))
const password = randomBytes(24).toString("hex")
const newPassword = randomBytes(24).toString("hex")
const watch = encodeAddress(randomBytes(32), 42)
const checks = []
const scope = process.env.SILT_AUDIT_ONLY && new RegExp(process.env.SILT_AUDIT_ONLY)
const rpcMethods = new Set()
const forbiddenMethods = new Set()
let context, page, origin, popup, account, errorCount = 0
const button = (p, name) => p.getByRole("button", {name, exact:true})
const link = (p, name) => p.getByRole("link", {name, exact:true})
const heading = (p, name) => p.getByRole("heading", {name, exact:true})
const text = (p, name) => p.getByText(name, {exact:true})
const directory = p => p.getByRole("region", {name:"All Accounts", exact:true})
const gear = p => p.getByRole("button", {name:/Silt network settings/i})
async function check(name, run) {
  if (scope && !scope.test(name)) return
  try {
    await run()
    checks.push({name, status:"pass"})
    console.log("PASS", name)
  } catch (e) {
    errorCount++
    // Avoid logging form values, passwords, or recovery words in a failure receipt.
    const lines = String(e.message).replace(/\x1b\[[0-9;]*m/g, "").split("\n")
    const message = [lines[0], lines.find(line => /Locator:|waiting for (?:locator|getBy)/.test(line))].filter(Boolean).join(" ").slice(0, 320)
    checks.push({name, status:"fail", message})
    console.error("FAIL", name, message)
  }
}
async function portfolio(p, mode) {
  await p.goto("about:blank")
  const target = new URL(p === popup ? manifest.action.default_popup : "dashboard.html", origin)
  target.hash = "/portfolio"
  await p.goto(target.href)
  const all = directory(p)
  await expect(all).toBeVisible()
  if (mode) await all.getByRole("button", {name:new RegExp(mode)}).click()
}
async function dashboardSettings(name) {
  await page.bringToFront()
  await page.goto("about:blank")
  await page.goto(origin + "/dashboard.html#/portfolio")
  await button(page, "Settings").click()
  await link(page, name).click()
}
async function quick() {
  await button(popup, "More").click()
  await button(popup, "Quick Settings").click()
  await expect(button(popup, "Close")).toBeVisible()
}
async function palette(p) {
  const orb = p.locator("#silt-portfolio .silt-wallet-card > svg").first()
  await expect(orb).toBeVisible()
  const { width, height } = await orb.boundingBox()
  assert.ok(width > 200 && height > 45, "Colored artwork must cover the balance card")
  return orb.locator("stop").evaluateAll(stops => stops.map(stop => getComputedStyle(stop).stopColor).join("|"))
}
async function fitsDialog(control) {
  await expect(control).toBeVisible()
  assert.ok(await control.evaluate(element => {
    for (let node = element; node; node = node.parentElement) {
      if (node.getBoundingClientRect().width > innerWidth + 1 || node.scrollWidth > node.clientWidth + 1) return false
    }
    return true
  }), "Recovery content overflows the narrow screen")
}
async function shot(p, name) {
  if (!output) return
  const balance = p.locator("#silt-balance").or(p.getByRole("heading", {name:"SILT portfolio free balance"}).locator("..").locator("strong"))
  await expect(balance).toHaveText(/[0-9•]/, {timeout:20000})
  await p.locator("#silt-portfolio").screenshot({path:join(output, name+".png")})
}

try {
  if (output) await mkdir(output, {recursive:true})
  context = await chromium.launchPersistentContext(profile, {
    executablePath:process.env.SILT_CHROMIUM || chromium.executablePath(), headless:true,
    ignoreDefaultArgs:["--disable-extensions"],
    args:["--disable-sync", "--disable-background-networking", "--disable-extensions-except="+extension, "--load-extension="+extension],
  })
  context.setDefaultTimeout(4500)
  const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker")
  origin = worker.url().split("/").slice(0,3).join("/")
  await context.route("https://rpc.siltnetwork.org/", async route => {
    const {method} = route.request().postDataJSON()
    rpcMethods.add(method)
    if (!/^(chain_get|state_get|state_queryStorageAt$|state_call$|system_chain$)/.test(method)) {
      forbiddenMethods.add(method)
      return route.abort()
    }
    await route.continue()
  })
  page = context.pages().find(p => p.url().startsWith(origin+"/onboarding")) || await context.newPage()
  await page.goto(origin+"/onboarding.html")
  await page.getByTestId("onboarding-get-started-button").click()
  await page.locator('input[name="password"]').fill(password)
  await page.locator('input[name="passwordConfirm"]').fill(password)
  await page.getByTestId("onboarding-password-confirm-button").click()
  await page.getByTestId("silt-create-account").click()
  const reveal = page.getByTestId("silt-recovery-words")
  await reveal.locator("button").first().click()
  const words = await reveal.locator("span.notranslate").allTextContents()
  await page.getByTestId("silt-verify-backup").click()
  const index = Number(await page.getByTestId("silt-verify-index").innerText())-1
  await page.getByLabel("Account name").fill("Primary test")
  await page.getByTestId("silt-verify-word").fill(words[index])
  await page.getByTestId("silt-save-account").click()
  await page.getByTestId("onboarding-enter-talisman-button").click()
  await page.locator("#silt-receive").click()
  account = await page.locator("#silt-address").innerText()
  await page.getByTestId("sidebar-account-list").getByRole("button", {name:"Add Account"}).click()
  await page.locator("#silt-watch-add").click()
  await page.locator("#silt-watch-name").fill("Watched test")
  await page.locator("#silt-watch-address").fill(watch)
  await page.locator("#silt-watch-save").click()
  await expect(page.locator("#silt-watch-only")).toBeVisible()
  popup = await context.newPage()
  await popup.setViewportSize({width:400, height:600})

  for (const p of [page, popup]) {
    const surface = p === page ? "Dashboard" : "Popup"
    await portfolio(p)
    await check(surface+" / aggregate directory and permissions", async () => {
      await expect(directory(p).getByRole("list").getByRole("button")).toHaveCount(2)
      await expect(directory(p).getByRole("button", {name:/Watched test/})).toContainText("Watch only")
      await expect(directory(p).getByRole("button", {name:/Primary test/}).locator(".silt-account-access")).toHaveText(/^Account/)
    })
    await check(surface+" / aggregate color survives reentry", async () => {
      const all = await palette(p)
      await shot(p,surface+"-all")
      await directory(p).getByRole("button",{name:/Primary test/}).click()
      const single = await palette(p)
      assert.notEqual(all, single)
      await shot(p,surface+"-single")
      await p.getByLabel("Silt account",{exact:true}).selectOption({label:"All Accounts"})
      assert.equal(await palette(p), all)
    })
    await portfolio(p)
    await check(surface+" / aggregate network gear and Advanced disclosure", async () => {
      await gear(p).click()
      const advanced = text(p, "Advanced")
      await advanced.click()
      await expect(p.locator("#silt-endpoint")).toBeVisible()
      await advanced.press("Space")
      await expect(p.locator("#silt-endpoint")).toBeHidden()
      await gear(p).click()
      await expect(heading(p,"Silt Network")).toBeHidden()
      await expect(heading(p,"SILT portfolio free balance")).toBeVisible()
    })
    await portfolio(p, "Watched test")
    await check(surface+" / watch-only receive address, send restriction", async () => {
      await expect(p.locator("#silt-send")).toBeDisabled()
      await p.locator("#silt-receive").click()
      await expect(p.locator("#silt-address")).toHaveText(watch)
      await p.bringToFront()
      await button(p,"Copy to clipboard").click()
      await expect(button(p,"Copied successfully")).toBeVisible()
    })
    await portfolio(p,"Primary test")
    await check(surface+" / account gear returns to Receive", async () => {
      await p.locator("#silt-receive").click()
      await expect(p.locator("#silt-address")).toHaveText(account)
      await gear(p).click()
      await expect(heading(p,"Silt Network")).toBeVisible()
      await gear(p).click()
      await expect(p.locator("#silt-address")).toHaveText(account)
    })
    await portfolio(p,"Primary test")
    for (const area of ["markets","stake","plans","rewards","overview"]) {
      await check(surface+" / "+area+" route, selected tab and network result", async () => {
        await p.locator("#silt-"+area).click()
        await expect(p.locator("#silt-"+area)).toHaveAttribute("aria-current","page")
        await expect(p.locator(".silt-snapshot")).toContainText(/Block [\d,]+/, {timeout:18000})
        await expect(p.locator("#silt-error")).toHaveCount(0)
      })
    }
    await check(surface+" / free-balance help opens by keyboard", async () => {
      const help = p.getByLabel("About free balance")
      await gear(p).focus()
      await p.keyboard.press("Tab")
      await expect(help).toBeFocused()
      await expect(p.getByRole("tooltip")).toContainText("available to transfer")
      await help.press("Escape")
      await expect(p.getByRole("tooltip")).toBeHidden()
    })
    await check(surface+" / activity and portfolio navigation", async () => {
      await p.locator("#silt-activity").click()
      await expect(p.locator("#silt-activity")).toHaveAttribute("aria-current","page")
      await expect(p.locator("#silt-portfolio")).toContainText(/transaction|transfer|activity/i)
      await button(p,"Portfolio").click()
      await expect(p.locator("#silt-overview")).toHaveAttribute("aria-current","page")
    })
  }
  await portfolio(page)
  await portfolio(popup)
  await check("Dashboard / narrow layout retains accessible navigation", async () => {
    await page.setViewportSize({width:390,height:780})
    await expect(button(page,"Settings")).toBeVisible()
    assert.ok(await page.locator("#main").evaluate(node => node.scrollWidth <= innerWidth), "Portfolio overflows horizontally")
    await button(page,"Settings").click()
    assert.ok(await page.locator("#main").evaluate(node => node.scrollWidth <= innerWidth), "Settings overflows horizontally")
    await page.getByText("Settings menu",{exact:true}).click()
    await link(page,"About").click()
    await expect(heading(page,"About Silt Wallet")).toBeVisible()
  })
  await page.setViewportSize({width:1280,height:800})
  await check("General / blur balances on both screens", async () => {
    await dashboardSettings("General")
    const blur = page.getByRole("checkbox",{name:"Blur balances"})
    await blur.press("Space")
    await expect(blur).toBeChecked()
    await expect(directory(popup)).toContainText("•••• SILT", {timeout:18000})
    await blur.press("Space")
    await expect(directory(popup)).not.toContainText("•••• SILT")
  })
  await check("General / language chooser", async () => {
    await dashboardSettings("General")
    await button(page,"Language").click()
    await expect(heading(page,"Language")).toBeVisible()
    await button(page,"English").click()
    await expect(button(page,"English").locator("svg")).toBeVisible()
  })
  await check("Security / change auto-lock, persist after reload", async () => {
    await dashboardSettings("Security & Privacy")
    await page.getByText("Auto-lock timer",{exact:true}).click()
    await button(page,"15 minutes").click()
    await page.reload()
    await expect(button(page,"15 minutes").locator("svg")).toBeVisible()
  })
  await check("Recovery / list and About / release destinations", async () => {
    await dashboardSettings("Recovery Phrases")
    await expect(heading(page,"Recovery Phrases")).toBeVisible()
    await link(page,"About").click()
    await expect(heading(page,"About Silt Wallet")).toBeVisible()
    for (const [label, path] of [["Wallet guide","siltnetwork.org/docs/browser-wallet"],["Release notes","project-silt/wallet/releases"],["Privacy policy","project-silt/wallet/blob/main/PRIVACY"]]) {
      const opened = page.waitForEvent("popup")
      await button(page,label).click()
      const target = await opened
      await expect(target).toHaveURL(new RegExp(path), {timeout:12000})
      await target.close()
    }
  })
  await check("Manage / search, rename and clear search", async () => {
    await dashboardSettings("Manage Accounts")
    const search = page.getByPlaceholder("Search account or folder")
    await search.fill("Watched")
    await expect(button(page,"Actions for Primary test")).toBeHidden()
    await button(page,"Actions for Watched test").click()
    await text(page,"Rename").click()
    await page.getByPlaceholder("Choose a name").click()
    await page.getByPlaceholder("Choose a name").fill("Observed address")
    await button(page,"Rename").click()
    await search.fill("")
    await expect(button(page,"Actions for Observed address")).toBeVisible()
    await expect(button(page,"Actions for Primary test")).toBeVisible()
  })
  await check("Manage / Escape closes new folder without creating it", async () => {
    await dashboardSettings("Manage Accounts")
    await button(page,"Add Folder").click()
    const name = page.getByPlaceholder("Choose a name")
    await name.fill("Unsaved folder")
    await name.press("Escape")
    await expect(name).toBeHidden()
    await expect(text(page,"Unsaved folder")).toBeHidden()
  })
  await check("Manage / create a folder, drag account inside, visit folder", async () => {
    await dashboardSettings("Manage Accounts")
    await button(page,"Add Folder").click()
    await expect(button(page,"Save")).toBeDisabled()
    await page.getByPlaceholder("Choose a name").fill("Daily accounts")
    await button(page,"Save").click()
    await expect(text(page,"Daily accounts")).toBeVisible()
    const source = text(page,"Primary test")
    const target = text(page,"Drag accounts here")
    await expect(page.getByPlaceholder("Choose a name")).toBeHidden()
    await source.hover()
    await source.dragTo(target,{steps:20})
    await expect(target).toBeHidden()
    await page.reload()
    await expect(button(page,"Actions for Primary test")).toBeVisible()
    await expect(page.getByText("Drag accounts here",{exact:true})).toBeHidden()
    await button(page,"Collapse Daily accounts").click()
    const accountActions = page.locator('button[aria-label="Actions for Primary test"]')
    // An animated collapsed row stays mounted. Inert must prevent keyboard access.
    assert.ok(await accountActions.evaluate(el => {
      el.focus()
      return !!el.closest("[inert]") && document.activeElement !== el
    }), "Collapsed folder still accepts keyboard focus")
    await button(page,"Expand Daily accounts").click()
    await expect(button(page,"Actions for Primary test")).toBeVisible()
    await button(page,"Portfolio").click()
    await page.getByTestId("sidebar-account-list").getByRole("button",{name:/Daily accounts/}).click()
    await expect(heading(page,"Daily accounts")).toBeVisible()
    await expect(page.getByRole("region",{name:"Daily accounts"}).getByRole("list").getByRole("button")).toHaveCount(1)
  })
  await check("Manage / rename folder, cancel deletion, delete and preserve accounts", async () => {
    await dashboardSettings("Manage Accounts")
    await button(page,"Actions for Daily accounts").click()
    await text(page,"Rename").click()
    await page.getByPlaceholder("Choose a name").fill("Savings folder")
    await button(page,"Rename").click()
    await button(page,"Actions for Savings folder").click()
    await text(page,"Delete").click()
    await button(page,"Cancel").click()
    await button(page,"Actions for Savings folder").click()
    await text(page,"Delete").click()
    await button(page,"Delete").click()
    await expect(text(page,"Savings folder")).toBeHidden()
    await expect(button(page,"Actions for Primary test")).toBeVisible()
  })
  await portfolio(popup)
  await check("Quick Settings / named privacy toggle stays in sync across windows", async () => {
    await dashboardSettings("General")
    await quick()
    const quickBlur = popup.getByRole("checkbox",{name:"Blur balances"})
    await expect(quickBlur).toHaveCount(1)
    await page.getByRole("checkbox",{name:"Blur balances"}).press("Space")
    await expect(quickBlur).toBeChecked()
    await quickBlur.press("Space")
    await expect(page.getByRole("checkbox",{name:"Blur balances"})).not.toBeChecked()
  })
  await portfolio(popup)
  await check("Quick Settings / auto-lock chooser names the wallet and saves", async () => {
    await quick()
    await button(popup,"15 minutes").click()
    await expect(popup.getByText(/period of inactivity|stays unlocked while idle/)).toContainText("Silt")
    await button(popup,"30 minutes").click()
    await expect(button(popup,"Back to settings")).toBeHidden()
    await expect(button(popup,"30 minutes")).toBeVisible()
    await button(popup,"Close").click()
  })
  await portfolio(popup)
  await check("Popup / manage accounts toolbar and return to portfolio", async () => {
    await button(popup,"More").click()
    await button(popup,"Manage Accounts").click()
    await expect(button(popup,"Add Account")).toBeVisible()
    await button(popup,"Add Folder").click()
    await button(popup,"Cancel").click()
    await popup.getByRole("button",{name:/back|portfolio/i}).first().click()
    await expect(directory(popup)).toBeVisible()
  })
  await check("Popup / full screen reuses an open dashboard and keeps the selected Receive address", async () => {
    await dashboardSettings("General")
    const dashboardTabs = () => context.pages().filter(p => p.url().startsWith(origin+"/dashboard.html"))
    const existing = dashboardTabs()
    assert.ok(existing.length)
    await portfolio(popup,"Primary test")
    await popup.locator("#silt-receive").click()
    await button(popup,"Fullscreen").click()
    await expect.poll(() => popup.isClosed()).toBe(true)
    await expect.poll(async () => {
      for (const tab of existing) {
        if (!tab.isClosed() && await tab.locator("#silt-address").isVisible()
          && await tab.locator("#silt-address").innerText() === account) return true
      }
      return false
    }, {timeout:10000}).toBe(true)
    assert.equal(dashboardTabs().length, existing.length, "Fullscreen opened a duplicate dashboard")
  })
  if (!popup.isClosed()) await popup.close()
  popup = await context.newPage()
  await popup.setViewportSize({width:400,height:600})
  await portfolio(popup,"Primary test")
  await check("Popup / More sends from the current account and opens network settings", async () => {
    const send = popup.locator("#silt-send")
    await expect(popup.locator(".silt-snapshot")).toBeVisible()
    const available = await send.isEnabled()
    await button(popup,"More").click()
    if (available) {
      await button(popup,"Send Funds").click()
      await expect(popup).toHaveURL(/silt=send/)
      await button(popup,"More").click()
    } else {
      await expect(popup.getByRole("status").filter({hasText:"Sending opens"})).toBeVisible()
      await expect(button(popup,"Send Funds")).toHaveCount(0)
    }
    await button(popup,"Silt Network").click()
    await expect(heading(popup,"Silt Network")).toBeVisible()
    await gear(popup).click()
    await expect(heading(popup,"Silt Network")).toBeHidden()
  })
  await portfolio(popup)
  await check("Popup / language drawer opens, selects English and closes", async () => {
    await quick()
    await button(popup,"English").click()
    await expect(text(popup,"Choose your preferred language")).toBeVisible()
    await button(popup,"English").last().click()
    await expect(popup.getByRole("button",{name:"Back to settings"})).toBeHidden()
    await button(popup,"Close").click()
  })
  await check("Recovery / unlock, reveal generated words, hide and dismiss", async () => {
    await dashboardSettings("Recovery Phrases")
    await page.setViewportSize({width:390,height:780})
    try {
      await page.getByTestId("mnemonic-context-menu-trigger").click()
      await page.getByTestId("mnemonics-context-menu-item-backup").click()
      await page.getByTestId("mnemonic-acknowledge-button").click()
      await fitsDialog(page.getByPlaceholder("Enter password"))
      await page.getByPlaceholder("Enter password").fill(password)
      await button(page,"View Recovery Phrase").click()
      await expect(button(page,"Skip Verification")).toBeVisible()
      await fitsDialog(button(page,"Show recovery phrase"))
      await button(page,"Show recovery phrase").click()
      assert.ok((await page.locator("span.notranslate").allTextContents()).join(" ") === words.join(" "), "Revealed phrase must match this disposable account")
      await button(page,"Hide recovery phrase").click()
      await button(page,"Skip Verification").click()
      await expect(page.getByPlaceholder("Enter password")).toBeHidden()
    } finally {
      await page.setViewportSize({width:1280,height:800})
    }
  })
  await check("Watch-only / portfolio inclusion, remove cancellation and removal", async () => {
    await dashboardSettings("Manage Accounts")
    const menu = page.getByRole("button", {name:/^Actions for (Observed address|Watched test)$/})
    await menu.click()
    await text(page,"Add to portfolio").click()
    await menu.click()
    await expect(text(page,"Make followed-only account")).toBeVisible()
    await text(page,"Make followed-only account").click()
    await menu.click()
    await text(page,"Remove account").click()
    await button(page,"Cancel").click()
    await expect(menu).toBeVisible()
    await menu.click()
    await text(page,"Remove account").click()
    await button(page,"Remove").click()
    await expect(menu).toBeHidden()
    await expect(button(page,"Actions for Primary test")).toBeVisible()
    // Recreate the disposable watch entry so the lock/reopen test still covers a mixed wallet.
    await page.getByRole("button",{name:"Add Account",exact:true}).first().click()
    await page.locator("#silt-watch-add").click()
    await page.locator("#silt-watch-name").fill("Restored watch")
    await page.locator("#silt-watch-address").fill(watch)
    await page.locator("#silt-watch-save").click()
    await expect(page.locator("#silt-watch-only")).toBeVisible()
  })
  if (process.env.SILT_PUBLIC_TRANSFER_ID) await check("Transfer / public recipient history, details, refresh and reload", async () => {
    const id = process.env.SILT_PUBLIC_TRANSFER_ID
    assert.match(id, /^0x[0-9a-f]{64}$/)
    const response = await fetch("https://rpc.siltnetwork.org/history/v1/transactions/"+id)
    assert.ok(response.ok)
    const {transaction: tx} = await response.json()
    assert.ok(tx.success && tx.txId === id)
    const transfer = tx.transfers.find(t => t.from !== t.to)
    assert.ok(transfer)
    const recipient = encodeAddress(transfer.to,42)
    await dashboardSettings("Manage Accounts")
    await page.getByRole("button",{name:"Add Account",exact:true}).first().click()
    await page.locator("#silt-watch-add").click()
    await page.locator("#silt-watch-name").fill("Public transfer fixture")
    await page.locator("#silt-watch-address").fill(recipient)
    await page.locator("#silt-watch-save").click()
    await page.locator("#silt-activity").click()
    const grains = BigInt(transfer.amountGrains)
    const fraction = (grains % 1000000000n).toString().padStart(9,"0").replace(/0+$/, "")
    const amount = (grains / 1000000000n).toLocaleString("en-US") + (fraction ? "."+fraction : "")
    const row = page.locator(".silt-history-list li").filter({hasText:id})
    const verify = async () => {
      await expect(row.locator("summary")).toContainText("Received · "+amount+" "+transfer.asset,{timeout:18000})
      await expect(row.locator("summary")).toContainText("Block "+tx.height.toLocaleString("en-US"))
      await row.locator("summary").click()
      await expect(row.getByText(encodeAddress(transfer.from,42),{exact:true})).toBeVisible()
      await expect(row.getByText(id,{exact:true})).toBeVisible()
      await row.locator("summary").click()
    }
    await verify()
    await button(page,"Refresh history").click()
    await expect(page.locator("#silt-history")).toHaveAttribute("aria-busy","false")
    await page.reload()
    await verify()
  })
  await check("Security / change password then unlock mixed profile", async () => {
    await dashboardSettings("Security & Privacy")
    await page.getByTestId("change-password-button").click()
    await page.getByPlaceholder("Enter Old Password").fill(password)
    await page.getByPlaceholder("Enter New Password").fill(newPassword)
    const confirm = page.getByPlaceholder("Confirm New Password")
    await confirm.fill("unequal-test-value")
    await expect(button(page,"Submit")).toBeDisabled()
    await confirm.fill(newPassword)
    await button(page,"Submit").click()
    await expect(page.locator("#silt-portfolio")).toBeVisible({timeout:30000})
    await portfolio(popup)
    await button(popup,"More").click()
    await button(popup,"Lock Wallet").click()
    popup = await context.newPage()
    await popup.goto(origin+"/"+manifest.action.default_popup)
    await popup.locator('input[type="password"]').fill(newPassword)
    await button(popup,"Unlock").click()
    await expect(directory(popup)).toBeVisible()
  })
  await check("Recovery / deleting a phrase requires confirmation and Cancel keeps it", async () => {
    page = await context.newPage()
    await dashboardSettings("Recovery Phrases")
    const menu = page.getByTestId("mnemonic-context-menu-trigger")
    await menu.click()
    await text(page,"Delete").click()
    await expect(text(page,"Delete Recovery Phrase")).toBeVisible()
    await expect(button(page,"Delete")).toBeDisabled()
    await page.getByPlaceholder("Delete").fill("Delete")
    await expect(button(page,"Delete")).toBeEnabled()
    await button(page,"Cancel").click()
    await expect(page.getByPlaceholder("Delete")).toBeHidden()
    await menu.click()
    await text(page,"Delete").click()
    await expect(page.getByPlaceholder("Delete")).toHaveValue("")
    await expect(button(page,"Delete")).toBeDisabled()
    await button(page,"Cancel").click()
    await expect(menu).toBeVisible()
  })
  await check("Recovery / delete a generated phrase and retain the account address", async () => {
    await dashboardSettings("Recovery Phrases")
    await page.getByTestId("mnemonic-context-menu-trigger").click()
    await text(page,"Delete").click()
    await page.getByPlaceholder("Delete").fill("Delete")
    await button(page,"Delete").click()
    await expect(page.getByTestId("mnemonic-context-menu-trigger")).toHaveCount(0)
    await expect(page.getByText(/Recovery phrases saved in this wallet appear here/)).toBeVisible()
    await portfolio(page,"Primary test")
    await page.locator("#silt-receive").click()
    await expect(page.locator("#silt-address")).toHaveText(account)
  })
  await check("Reset / cancel then erase disposable wallet and return to onboarding", async () => {
    await portfolio(popup)
    await button(popup,"More").click()
    await button(popup,"Lock Wallet").click()
    popup = await context.newPage()
    await popup.goto(origin+"/"+manifest.action.default_popup)
    await text(popup, "Forgot Password?").click()
    await button(popup,"Reset Wallet").click()
    const phrase = popup.getByPlaceholder("Reset wallet")
    await phrase.fill("incorrect")
    await expect(button(popup,"Reset Wallet").last()).toBeDisabled()
    await button(popup,"Cancel").last().click()
    await expect(button(popup,"Unlock")).toBeVisible()
    await text(popup,"Forgot Password?").click()
    await button(popup,"Reset Wallet").click()
    await phrase.fill("Reset wallet")
    await button(popup,"Reset Wallet").last().click()
    let start
    await expect.poll(async () => {
      for (const tab of context.pages()) {
        if (tab.url().startsWith(origin+"/onboarding") && await tab.getByTestId("onboarding-get-started-button").isVisible()) {
          start = tab
          return true
        }
      }
      return false
    }, {timeout:20000}).toBe(true)
    await start.reload()
    const erased = await start.evaluate(async () => {
      const { keyring } = await chrome.storage.local.get("keyring")
      return { accounts: keyring?.accounts?.length ?? 0, recoveryPhrases: keyring?.mnemonics?.length ?? 0 }
    })
    assert.deepEqual(erased, { accounts: 0, recoveryPhrases: 0 }, "Reset must clear the saved keyring before setup begins")
    await start.getByTestId("onboarding-get-started-button").click()
    await expect(start.locator('input[name="password"]')).toBeVisible()
    await start.locator('input[name="password"]').fill(password)
    await start.locator('input[name="passwordConfirm"]').fill(password)
    await start.getByTestId("onboarding-password-confirm-button").click()
    const addWatch = start.getByTestId("silt-watch-account")
    const passwordError = start.locator("form .text-right.text-alert-warn").filter({ hasText: /\S/ })
    // Password creation performs the production password hash before navigation.
    await expect(addWatch.or(passwordError).first()).toBeVisible({ timeout: 20000 })
    assert.equal(await passwordError.count(), 0, "Password creation after reset returned a validation error")
    await addWatch.click()
    await start.locator("#silt-watch-name").fill("After reset")
    await start.locator("#silt-watch-address").fill(encodeAddress(randomBytes(32),42))
    await start.locator("#silt-watch-save").click()
    await start.getByTestId("onboarding-enter-talisman-button").click()
    await expect(start.getByLabel("Silt account",{exact:true}).locator("option")).toHaveCount(1)
    await expect(start.getByLabel("Silt account",{exact:true}).locator("option:checked")).toHaveText("After reset")
  })
  await check("RPC / all observed methods were read-only", async () => {
    assert.ok(rpcMethods.size > 0)
    assert.equal(forbiddenMethods.size,0)
  })
} finally {
  if (output) await writeFile(join(output,"click-audit.json"), JSON.stringify({
    version:manifest.version, inventorySha256:build, checks, readMethods:[...rpcMethods].sort(),
    publicTransferCompared: Boolean(process.env.SILT_PUBLIC_TRANSFER_ID),
    ...(scope && {filter:scope.source}),
  }, null, 2)+"\n")
  await context?.close()
  await rm(profile, {recursive:true, force:true})
}
console.log(checks.length+" interaction checks, "+errorCount+" failed")
if (errorCount) process.exitCode = 1
