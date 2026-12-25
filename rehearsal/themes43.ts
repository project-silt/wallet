// Settings → Appearance in the built extension: each theme is chosen by hand, shown at once in every
// open window, kept after a reload and while locked. Pictures of the main screens in each.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=private-dir SHOTS=dir node themes43.ts
import { readFileSync } from "node:fs"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { fund, giveBack, makeAccount } from "./account42.ts"
import { client } from "./devtx.ts"
import { estimate, versusLast } from "./lib/estimate.ts"
import { lastPrice, orderBook, subnets } from "./lib/reads.ts"
import { openWallet } from "./wallet.ts"

const themes = JSON.parse(
  readFileSync(new URL("../apps/extension/src/ui/theme/themes.json", import.meta.url), "utf8")
)
const wallet = await openWallet("themes43")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const POPUP = { width: 400, height: 600 }
const WIDE = { width: 1440, height: 900 }
const open = async (path: string, size = POPUP, wait = 5000) => {
  const page = await ctx.newPage()
  await page.setViewportSize(size)
  await page.goto(url(path))
  await page.waitForTimeout(wait)
  return page
}
const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(", ")})`
const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)
const variable = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name)

/** A market where buying for this little goes over 5%: past the best price, or past the last trade. */
const overFivePercent = async () => {
  for (const { netuid, symbol } of await subnets(client)) {
    const [book, last] = [await orderBook(client, netuid), await lastPrice(client, netuid)]
    for (const [amount, units] of [
      ["0.1", 10n ** 8n],
      ["1.5", 15n * 10n ** 8n],
    ] as const) {
      const near = estimate(book, "Buy", units)
      const any = estimate(book, "Buy", units, true)
      const far = near && (versusLast(near, "Buy", last) ?? 0) > 0.05
      if (far || (any?.used ?? 0n) > (near?.used ?? 0n)) return { netuid, symbol, amount }
    }
  }
}

const welcome = await open("onboarding.html", { width: 1280, height: 720 }, 3000)
await shot(welcome, "estuary-welcome")
check("a new wallet is Estuary", (await variable(welcome, "--color-primary")) === "#ffb27a")
await welcome.close()

const account = await makeAccount(wallet, "My account")
const { own } = account
try {
  await fund(check, own, 2)
  const settings = await open("dashboard.html#/settings/appearance", WIDE)
  const other = await open("popup.html#/portfolio")
  for (const [name, theme] of Object.entries<any>(themes)) {
    await settings.bringToFront()
    await settings.getByRole("button", { name: theme.name, exact: true }).click()
    await settings.waitForTimeout(800)
    await shot(settings, `${name}-settings`)
    const bg = rgb(theme.dark.bg)
    check(`${name}: chosen, the page changes`, (await background(settings)) === bg)
    check(
      `${name}: and so does a window that was open`,
      (await variable(other, "--color-primary")) === theme.dark.primary.toLowerCase()
    )
    await settings.reload({ waitUntil: "domcontentloaded" })
    check(
      `${name}: kept after a reload, before the app starts`,
      (await background(settings)) === bg
    )
    await settings.getByRole("button", { name: theme.name, exact: true }).waitFor()

    for (const [file, path, size, wait] of [
      ["popup", "popup.html#/portfolio", POPUP, 6000],
      ["popup-tokens", `popup.html#/portfolio/tokens?account=${own}`, POPUP, 6000],
      ["dashboard", "dashboard.html#/portfolio/tokens", WIDE, 7000],
      ["asset", "dashboard.html#/portfolio/tokens/ORCA", WIDE, 7000],
      ["subnets", "dashboard.html#/bittensor/subnets", WIDE, 9000],
      ["subnet", "dashboard.html#/bittensor/subnets/2", WIDE, 11_000],
      ["activity", "dashboard.html#/tx-history", WIDE, 4000],
      ["general", "dashboard.html#/settings/general", WIDE, 3000],
      ["network", "dashboard.html#/settings/network", WIDE, 3000],
      ["accounts", "dashboard.html#/settings/accounts", WIDE, 3000],
      ["add", "dashboard.html#/accounts/add", WIDE, 3000],
    ] as const) {
      const page = await open(path, size, wait)
      await page.mouse.move(2, 2)
      await page.waitForTimeout(300)
      await shot(page, `${name}-${file}`)
      await page.close()
    }

    const menu = await open("popup.html#/portfolio", POPUP, 4000)
    await menu.locator("button").last().click()
    await menu.waitForTimeout(1000)
    await shot(menu, `${name}-menu`)
    await menu.close()

    const receive = await open("dashboard.html#/portfolio/tokens", WIDE)
    await receive.getByRole("button", { name: "Receive" }).first().click()
    await receive.waitForTimeout(2500)
    const row = receive.locator("#copy-address-modal").getByText("My account").first()
    await row.locator("xpath=ancestor::div[.//button][1]").locator("button").first().click()
    await receive.waitForTimeout(2500)
    await shot(receive, `${name}-receive`)
    await receive.close()

    const swap = await open("popup.html#/portfolio", POPUP)
    await swap.getByRole("button", { name: "Swap", exact: true }).first().click()
    const modal = swap.locator("#swap-modal")
    for (const [i, token] of ["SILT", "ORCA"].entries()) {
      await modal.locator("button[aria-haspopup=dialog]").nth(i).click()
      const rows = swap.locator("#swap-modal-token-picker").getByTestId("token-picker-row")
      await rows.first().waitFor()
      if (i === 1) await shot(swap, `${name}-picker`)
      await rows.getByText(token, { exact: true }).first().click()
      await swap.waitForTimeout(800)
    }
    await modal.locator("#swap-amount-input").fill("0.1")
    await swap.waitForTimeout(4000)
    await shot(swap, `${name}-swap`)
    const box = modal.locator("input[type=checkbox]")
    if (await box.count()) await box.first().check()
    await modal.getByRole("button", { name: "Review", exact: true }).click()
    await modal.getByTestId("review").waitFor()
    await swap.waitForTimeout(2500)
    await shot(swap, `${name}-swap-review`)
    await swap.close()

    // a price more than 5% off: the warning on the form and on the signing screen, nothing signed
    const market = await overFivePercent()
    check(`${name}: a market more than 5% off to look at`, !!market, market?.symbol)
    if (market) {
      const warn = await open("popup.html#/portfolio", POPUP)
      await warn.getByRole("button", { name: "Swap", exact: true }).first().click()
      const form = warn.locator("#swap-modal")
      for (const [i, token] of ["SILT", market.symbol].entries()) {
        await form.locator("button[aria-haspopup=dialog]").nth(i).click()
        const rows = warn.locator("#swap-modal-token-picker").getByTestId("token-picker-row")
        await rows.first().waitFor()
        await warn
          .locator("#swap-modal-token-picker")
          .getByPlaceholder("Search by token")
          .fill(token)
        await rows.getByText(token, { exact: true }).first().click()
        await warn.waitForTimeout(800)
      }
      await form.locator("#swap-amount-input").fill(market.amount)
      const tick = form.locator("input[type=checkbox]").first()
      await tick.waitFor()
      await tick.scrollIntoViewIfNeeded()
      await shot(warn, `${name}-warning`)
      await tick.check()
      await form.getByRole("button", { name: "Review", exact: true }).click()
      await form.getByTestId("review").waitFor()
      const said = form.getByText(/You chose to trade at any price/)
      await said.waitFor()
      await said.scrollIntoViewIfNeeded()
      await warn.waitForTimeout(2500)
      await shot(warn, `${name}-warning-review`)
      check(`${name}: the signing screen warns about the price`, await said.isVisible())
      await warn.close()
    }

    const send = await open(`popup.html#/send?from=${own}`, POPUP, 2000)
    await send.getByTestId("token-picker-row").first().click()
    await send.waitForTimeout(1500)
    await send
      .getByPlaceholder("Enter address")
      .fill("5D6FeUcf4HZVV7oJq6FaGoHKwCjjWSPgvoDyu5fUtLXBugsH")
    await send.waitForTimeout(2000)
    await shot(send, `${name}-recipient`)
    await send.keyboard.press("Enter")
    await send.locator("input").first().fill("0.1")
    await send.waitForTimeout(4000)
    await shot(send, `${name}-send`)
    await send.close()
  }

  // site storage blocked by the browser: the wallet still opens, in the chosen theme (W7, TH-1)
  const blocked = await ctx.newPage()
  await blocked.addInitScript(() =>
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Access is denied for this document.", "SecurityError")
      },
    })
  )
  await blocked.setViewportSize(POPUP)
  await blocked.goto(url("popup.html#/portfolio"))
  await blocked.waitForTimeout(5000)
  const shown = await blocked.getByText("Total Portfolio").first().isVisible()
  await shot(blocked, "storage-blocked")
  check("site storage blocked: the wallet still opens", shown)
  check(
    "and it is in the chosen theme",
    (await background(blocked)) === rgb((Object.values(themes).at(-1) as any).dark.bg)
  )
  await blocked.close()

  // locked, the login screen is in the theme too
  const last = Object.keys(themes).at(-1) as string
  const locked = await open("popup.html#/portfolio", POPUP, 4000)
  await locked.locator("button").last().click()
  await locked.getByText("Lock wallet").click() // this closes every wallet window
  await new Promise((done) => setTimeout(done, 3000))
  const login = await open("popup.html", POPUP, 4000)
  await shot(login, `${last}-login`)
  check("locked, it stays in the theme", (await background(login)) === rgb(themes[last].dark.bg))
} catch (e) {
  check("it ran to the end", false, String(e))
  for (const [i, p] of ctx.pages().entries()) await shot(p, `stopped-${i}`).catch(() => {})
} finally {
  await giveBack(check, account)
}
const failed = await finish()
client.close()
console.log(`\n${failed} failed`)
process.exit(failed ? 1 : 0)
