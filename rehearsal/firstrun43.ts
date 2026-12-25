// The first run of a new wallet: create or import, with every way to leave half-way (W7's list), and
// an update from an older package. Nothing is sent. With FAUCET=1 the portfolio's faucet link is opened.
//
//   CHROMIUM=… EXT=dir OLD=dir SILT_CORE_NODE=dir SHOTS=dir node firstrun43.ts
import { cpSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { type BrowserContext, chromium, type Page } from "../node_modules/playwright-core/index.mjs"
import { CryptoType, Keypair } from "./devtx.ts"
import { openWallet, PASSWORD, startImport, startNew } from "./wallet.ts"

const ONLY = process.env.ONLY?.split(",")
let failed = 0
type Wallet = Awaited<ReturnType<typeof openWallet>>
const scenario = async (name: string, run: (w: Wallet & { page: Page }) => Promise<void>) => {
  if (ONLY && !ONLY.includes(name)) return
  console.log(`---- ${name}`)
  const wallet = await openWallet(`firstrun-${name}`)
  wallet.ctx.setDefaultTimeout(30_000)
  const page = await wallet.ctx.newPage()
  await page.setViewportSize({ width: 1280, height: 800 })
  try {
    await run({ ...wallet, page })
  } catch (e) {
    await wallet.shot(page, `failed-${name}`).catch(() => {})
    wallet.check(`${name} ran to the end`, false, String((e as Error).message).slice(0, 300))
  }
  failed += await wallet.finish()
}

const storage = (page: Page) =>
  page.evaluate(async () => {
    const { local, session } = (globalThis as any).chrome.storage
    return JSON.stringify([await local.get(null), await session.get(null), { ...localStorage }])
  })
const keyring = async (page: Page) => {
  const all = JSON.parse(await storage(page))[0]
  return (all.keyring ?? { accounts: [], mnemonics: [] }) as {
    accounts: { address: string; curve: string; name: string }[]
    mnemonics: { confirmed: boolean }[]
  }
}
const reveal = (page: Page) => page.locator("div:has(> span > .notranslate) > button").click()
const words = async (page: Page) =>
  (await page.locator("span.notranslate").allInnerTexts()).map((w) => w.trim())
const addressOf = (list: string[]): string =>
  Keypair.fromMnemonic(list.join(" "), CryptoType.MlDsa65Fixed).ss58Address
const one = async ({ check }: Wallet, page: Page, what: string) => {
  const { accounts, mnemonics } = await keyring(page)
  check(
    `${what}: one account, one phrase`,
    accounts.length === 1 && mnemonics.length === 1,
    `${accounts.length}, ${mnemonics.length}`
  )
  return { account: accounts[0], mnemonic: mnemonics[0] }
}
const fillPassword = async (page: Page, password = PASSWORD) => {
  await page.locator("input[type=password]").nth(0).fill(password)
  await page.locator("input[type=password]").nth(1).fill(password)
}
const onPortfolio = (page: Page) => page.waitForURL(/dashboard\.html#\/portfolio/)
// 4.4: a new wallet is on mainnet: "Connecting to Silt…" until it answers, then the next step is
// Receive SILT. The faucet is the testnet's only.
const faucet = (page: Page) =>
  page
    .getByTestId("section-get-started")
    .getByText("Receive SILT", { exact: true })
    .or(page.getByTestId("connection-message").getByText("Connecting to Silt…"))
    .first()

await scenario("new", async (w) => {
  const { page, url, shot, check } = w
  await page.goto(url("onboarding.html"))
  await page.getByTestId("onboarding-import-wallet-button").waitFor()
  await page.waitForTimeout(1200)
  await shot(page, "1-welcome")
  // the wrong choice can be undone
  await page.getByTestId("onboarding-import-wallet-button").click()
  await page.getByLabel("Password", { exact: true }).waitFor()
  await page.locator("button").first().click()
  await page.getByTestId("onboarding-new-wallet-button").click()
  await fillPassword(page)
  await page.waitForTimeout(800)
  await shot(page, "2-password")
  const empty = await keyring(page)
  check("nothing is made before the password", !empty.accounts.length && !empty.mnemonics.length)
  await page.getByTestId("onboarding-password-confirm-button").click()
  const verify = page.getByTestId("onboarding-verify-button")
  await verify.waitFor()
  await page.waitForTimeout(800)
  await shot(page, "3-words-hidden")
  check("Verify waits until the words were shown", await verify.isDisabled())
  const before = await one(w, page, "on the words page")
  check("marked as not backed up", before.mnemonic.confirmed === false)
  await reveal(page)
  await page.mouse.move(5, 5)
  const list = await words(page)
  check("24 words", list.length === 24)
  check("they are the stored account's", addressOf(list) === before.account.address)
  const warning = "Anyone with these words controls your SILT. Clear your clipboard after pasting."
  check("the copy warning is by the button", await page.getByText(warning).isVisible())
  await page.waitForTimeout(500)
  await shot(page, "4-words-shown")
  // refused first, then allowed
  await page.evaluate(() => {
    const own = navigator.clipboard.writeText.bind(navigator.clipboard)
    ;(globalThis as any).allow = () => {
      navigator.clipboard.writeText = own
    }
    navigator.clipboard.writeText = () => Promise.reject(new Error("no"))
  })
  await page.getByText("Copy the words").click()
  await page.getByText("The words couldn't be copied.").waitFor()
  check("a refused copy says so", !(await page.getByText("Copied", { exact: true }).count()))
  await page.evaluate(() => {
    ;(globalThis as any).allow()
    ;(globalThis as any).copied = undefined
    const own = navigator.clipboard.writeText.bind(navigator.clipboard)
    navigator.clipboard.writeText = (text: string) => {
      ;(globalThis as any).copied = text
      return own(text)
    }
  })
  await page.getByText("Copy the words").click()
  await page.getByText("Copied", { exact: true }).waitFor()
  check(
    "Copy the words copies them",
    (await page.evaluate(() => (globalThis as any).copied)) === list.join(" ")
  )
  check("no text promises to clear the clipboard", !(await page.getByText(/60 seconds/).count()))
  const all = await storage(page)
  check(
    "nothing secret is stored in the clear",
    !all.includes(list.slice(0, 3).join(" ")) && !all.includes(PASSWORD)
  )
  await verify.click()
  const done = page.getByRole("button", { name: "Verify recovery words" })
  await done.waitFor()
  await page.waitForTimeout(500)
  await shot(page, "5-verify")
  const options = page.locator("button:has(> .notranslate)")
  for (const word of list) {
    const texts = await options.allInnerTexts()
    const enabled = await options.evaluateAll((l) => l.map((b) => !(b as any).disabled))
    await options.nth(texts.findIndex((t, i) => t.trim() === word && enabled[i])).click()
  }
  await page.mouse.move(5, 5)
  await shot(page, "6-verified")
  await done.click()
  await onPortfolio(page)
  await faucet(page).waitFor()
  await page.waitForTimeout(3000)
  await shot(page, "7-portfolio")
  const after = await one(w, page, "at the end")
  check("marked as backed up", after.mnemonic.confirmed === true)
  check(
    "no empty screen: Receive SILT, or Connecting to Silt… before mainnet answers",
    await faucet(page).isVisible(),
    (await faucet(page).innerText()).trim()
  )
  check("no faucet on mainnet", !(await page.getByText(/faucet|free testnet SILT/i).count()))
  await page.getByRole("button", { name: "Receive", exact: true }).first().click()
  check(
    "Receive opens the account's address",
    await page
      .locator("#copy-address-modal")
      .waitFor()
      .then(
        () => true,
        () => false
      )
  )
  await page.goto(url("onboarding.html"))
  await onPortfolio(page)
  check("onboarding.html opens the portfolio now", true)
  await one(w, page, "after that")
})

await scenario("later", async (w) => {
  const { page, ctx, url, shot, check } = w
  await startNew(page, url)
  await reveal(page)
  const list = await words(page)
  await page.getByTestId("onboarding-backup-later-button").click()
  await onPortfolio(page)
  await faucet(page).waitFor()
  check("not backed up", (await one(w, page, "later")).mnemonic.confirmed === false)
  const popup = await ctx.newPage()
  await popup.setViewportSize({ width: 400, height: 600 })
  await popup.goto(url("popup.html#/portfolio"))
  await popup.getByText("Back up your recovery words").waitFor()
  await popup.waitForTimeout(2500)
  await shot(popup, "8-reminder")
  check("the popup reminds", true)
  await popup.close()
  await page.goto(url("dashboard.html#/settings/mnemonics"))
  await page.getByText("My account").first().waitFor()
  check(
    "Settings doesn't show the words by itself",
    !(await page.locator("body").innerText()).includes(list[0] + " ")
  )
})

await scenario("half-way", async (w) => {
  const { page, url, check } = w
  // a double click on Continue
  await page.goto(url("onboarding.html"))
  await page.getByTestId("onboarding-new-wallet-button").click()
  await fillPassword(page)
  await page.getByTestId("onboarding-password-confirm-button").dblclick()
  await page.getByTestId("onboarding-verify-button").waitFor()
  const first = await one(w, page, "double click")
  // the browser's Back button, then New again: the same words
  await reveal(page)
  const list = await words(page)
  await page.goBack()
  await page.getByTestId("onboarding-new-wallet-button").click()
  await page.getByRole("button", { name: "Continue" }).click()
  await page.getByTestId("onboarding-verify-button").waitFor()
  await reveal(page)
  check("back and again: the same words", (await words(page)).join() === list.join())
  await one(w, page, "back and again")
  // a reload: the words are gone, the account and the reminder stay
  await page.reload()
  await onPortfolio(page)
  const after = await one(w, page, "reload")
  check("the same account", after.account.address === first.account.address)
  check("still not backed up", after.mnemonic.confirmed === false)
})

await scenario("lock", async (w) => {
  const { page, ctx, url, shot, check } = w
  await startNew(page, url)
  await reveal(page)
  const list = await words(page)
  const popup = await ctx.newPage()
  await popup.setViewportSize({ width: 400, height: 600 })
  await popup.goto(url("popup.html#/portfolio"))
  await popup.waitForTimeout(2500)
  await popup.locator("button").last().click()
  await popup.getByText("Lock Wallet").click()
  await new Promise((r) => setTimeout(r, 4000))
  const left = ctx.pages().filter((p) => !p.isClosed() && p.url().startsWith("chrome-extension"))
  const texts = await Promise.all(
    left.map((p) =>
      p
        .locator("body")
        .innerText({ timeout: 3000 })
        .catch(() => "")
    )
  )
  check(
    "once locked, no page shows the words",
    !texts.some((t) => list.slice(0, 6).every((x) => t.includes(x)))
  )
  const again = await ctx.newPage()
  await again.goto(url("dashboard.html#/settings/mnemonics"))
  await again.waitForTimeout(3000)
  await shot(again, "locked")
  check(
    "the wallet asks for its password",
    await again
      .getByText(/unlock/i)
      .first()
      .isVisible()
  )
})

await scenario("two-tabs", async (w) => {
  const { page, ctx, url, check } = w
  const other = await ctx.newPage()
  for (const p of [page, other]) {
    await p.goto(url("onboarding.html"))
    await p.getByTestId("onboarding-new-wallet-button").click()
  }
  await fillPassword(page)
  await fillPassword(other, "another-password")
  await page.getByTestId("onboarding-password-confirm-button").click()
  await other
    .getByTestId("onboarding-password-confirm-button")
    .click({ timeout: 5000 })
    .catch(() => {})
  await page.getByTestId("onboarding-verify-button").waitFor()
  await other.waitForTimeout(3000)
  await one(w, page, "two tabs")
  check("the second tab goes to the wallet", /dashboard\.html#\/portfolio/.test(other.url()))
  const opens = (pass: string) =>
    page.evaluate(
      async (password) =>
        new Promise((done) => {
          const { runtime } = (globalThis as any).chrome
          const port = runtime.connect({ name: "silt-wallet-extension" })
          port.onMessage.addListener((m: any) => done(m.error ?? m.response))
          port.postMessage({ id: "t", message: "pri(app.checkPassword)", request: { password } })
        }),
      pass
    )
  const [mine, others] = [await opens(PASSWORD), await opens("another-password")]
  check("the first password stays", mine === true && others !== true, `${mine}; ${others}`)
})

await scenario("import", async (w) => {
  const { page, url, shot, check } = w
  await startImport(page, url)
  await page.waitForTimeout(1500)
  await shot(page, "9-import")
  const none = async (what: string) => {
    const { accounts, mnemonics } = await keyring(page)
    check(`${what}: nothing in the wallet yet`, !accounts.length && !mnemonics.length)
  }
  await none("the import screen")
  check(
    "no old product is named",
    !/Silt Wallet \d|3\.x|siltcli|v1|v2/i.test(await page.innerText("body"))
  )
  const mined = page.getByText("Have SILT from mining?")
  check("one small link for miners", (await mined.count()) === 1)
  await mined.click()
  await page.getByText("Add your mining account").waitFor()
  await page.getByText("Have a backup file instead? Open it").click()
  await page.getByText("Choose the backup file of your mining account").waitFor()
  await page.goto(url("dashboard.html#/accounts/add?methodType=import"))
  await page.getByRole("button", { name: /^Recovery words/ }).click()
  await page.getByPlaceholder("Choose a name").fill("Mine")
  const phrase = page.getByPlaceholder("Enter your 24 recovery words")
  await phrase.fill("these are not the words of any wallet")
  await page.waitForTimeout(800)
  const add = page.getByTestId("account-add-mnemonic-import-button")
  check("wrong words can't be imported", await add.isDisabled())
  const list = (Keypair.generateMnemonic(24) as string).split(" ")
  await phrase.fill(list.join(" "))
  const found = page.getByTestId("phrase-account")
  await found.waitFor()
  await page.waitForTimeout(2500)
  check("one account, without a choice", (await found.getByRole("button").count()) === 0)
  check("the current account of those words", (await found.innerText()).includes(addressOf(list)))
  check("the miners' link stands below", await mined.isVisible())
  await shot(page, "10-import-words")
  await page.goto(url("dashboard.html#/portfolio"))
  await page.waitForTimeout(2500)
  await none("left half-way")
  await page.goto(url("dashboard.html#/accounts/add/mnemonic"))
  await page.getByPlaceholder("Choose a name").fill("Mine")
  await phrase.fill(list.join(" "))
  await found.waitFor()
  await add.click()
  await onPortfolio(page)
  const { account, mnemonic } = await one(w, page, "imported")
  check("the account of those words", account.address === addressOf(list))
  check("an imported phrase is backed up", mnemonic.confirmed === true)
  await faucet(page).waitFor()
  await page.waitForTimeout(2000)
  await shot(page, "11-imported")
})

await scenario("small", async (w) => {
  // 640 x 400 is a 1280 x 800 window at 200% zoom
  const { page, url, shot, check } = w
  await page.setViewportSize({ width: 640, height: 400 })
  const fits = async (what: string) =>
    check(
      `${what}: no sideways scrolling`,
      await page.evaluate(() => {
        const box = document.getElementById("main") ?? document.documentElement
        return box.scrollWidth <= box.clientWidth + 1
      })
    )
  const reach = async (what: string, l: ReturnType<Page["getByText"]>) => {
    await l.scrollIntoViewIfNeeded()
    const b = await l.boundingBox()
    check(
      `${what} can be reached`,
      !!b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 641 && b.y + b.height <= 401,
      JSON.stringify(b)
    )
  }
  await page.goto(url("onboarding.html"))
  await reach("Create", page.getByTestId("onboarding-new-wallet-button"))
  await reach("Import", page.getByTestId("onboarding-import-wallet-button"))
  await fits("welcome")
  await shot(page, "small-1-welcome")
  await page.getByTestId("onboarding-new-wallet-button").click()
  await fillPassword(page)
  await fits("password")
  await reach("the password form", page.getByLabel("Password", { exact: true }))
  await page.getByTestId("onboarding-password-confirm-button").click()
  await page.getByTestId("onboarding-verify-button").waitFor()
  await fits("words")
  await reveal(page)
  const spans = page.locator("span.notranslate")
  await reach("the first word", spans.first())
  await reach("the last word", spans.last())
  await shot(page, "small-2-words")
  await reach("the warning", page.getByText(/^Anyone with these words/))
  await reach("Copy", page.getByText("Copy the words"))
  await reach("Back up later", page.getByTestId("onboarding-backup-later-button"))
  await page.getByTestId("onboarding-verify-button").click()
  await fits("verify")
  await shot(page, "small-3-verify")
  await reach("Complete", page.getByRole("button", { name: "Verify recovery words" }))
})

if (process.env.OLD && (!ONLY || ONLY.includes("update"))) {
  console.log("---- update")
  const dir = mkdtempSync(`${tmpdir()}/silt-update-`)
  const ext = `${dir}/ext`
  const start = async (): Promise<{ ctx: BrowserContext; base: string }> => {
    const ctx = await chromium.launchPersistentContext(`${dir}/profile`, {
      executablePath: process.env.CHROMIUM,
      headless: true,
      args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
    })
    const [sw] = ctx.serviceWorkers()
    const worker = sw ?? (await ctx.waitForEvent("serviceworker"))
    return { ctx, base: `chrome-extension://${new URL(worker.url()).host}/` }
  }
  const check = (what: string, ok: boolean, detail = "") => {
    console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`)
    if (!ok) failed++
  }
  cpSync(process.env.OLD, ext, { recursive: true })
  let { ctx, base } = await start()
  let page = await ctx.newPage()
  await page.goto(`${base}onboarding.html`)
  await page.getByTestId("onboarding-get-started-button").click()
  await fillPassword(page)
  await page.getByTestId("onboarding-password-confirm-button").click()
  await page.getByTestId("onboarding-enter-talisman-button").click()
  await page.waitForTimeout(2500)
  await page.goto(`${base}dashboard.html#/accounts/add/derived`)
  await page.getByPlaceholder("Choose a name").fill("Old account")
  await page.getByTestId("account-add-new-account-button").click()
  await page.getByTestId("mnemonic-acknowledge-button").click()
  await page.getByTestId("mnemonic-skip-verification-button").click()
  await page.waitForTimeout(4000)
  const version = () =>
    page.evaluate(() => (globalThis as any).chrome.runtime.getManifest().version)
  const [from, before] = [await version(), JSON.stringify(await keyring(page))]
  await ctx.close()
  rmSync(ext, { recursive: true })
  cpSync(process.env.EXT ?? "", ext, { recursive: true })
  ;({ ctx, base } = await start())
  await new Promise((r) => setTimeout(r, 4000))
  check(
    "an updated wallet doesn't open the Welcome page",
    !ctx.pages().some((p) => p.url().includes("onboarding")),
    ctx
      .pages()
      .map((p) => p.url())
      .join(", ")
  )
  page = await ctx.newPage()
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto(`${base}popup.html#/portfolio`)
  const box = page.locator("input[type=password]")
  await box.waitFor()
  check(`updated from ${from} to ${await version()}`, from !== (await version()))
  check("accounts and phrases are as they were", JSON.stringify(await keyring(page)) === before)
  await box.fill(PASSWORD)
  await box.press("Enter")
  await page.getByText("Old account").first().waitFor({ timeout: 30_000 })
  check("the old password opens it", true)
  await page.goto(`${base}onboarding.html`)
  await page.waitForURL(/dashboard\.html#\/portfolio/)
  check("onboarding.html opens the portfolio", JSON.stringify(await keyring(page)) === before)
  await ctx.close()
  rmSync(dir, { recursive: true, force: true })
}

console.log(failed ? `\n${failed} FAILED` : "\nAll passed")
process.exit(failed ? 1 : 0)
