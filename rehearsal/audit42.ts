// The ten "fix before 4.2.0" findings of the design audit (Dec 12), each looked at in the built
// extension on the testnet with a throwaway account. W-07's rejection is made up in the page:
// nothing is sent. Only W-08's cancellation is signed.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=private-dir SHOTS=dir node audit42.ts
import type { Locator, Page } from "../node_modules/playwright-core/index.mjs"
import { fund, giveBack, makeAccount, sendOrStop } from "./account42.ts"
import { client, funder } from "./devtx.ts"
import { placeOffer, transferAlpha } from "./lib/calls.ts"
import { offersOf, orderBook } from "./lib/reads.ts"
import { openWallet } from "./wallet.ts"

const wallet = await openWallet("audit42")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const account = await makeAccount(wallet, "My audit account with a long name")
const { own, kp } = account
const ONLY = process.env.ONLY?.split(",")
const want = (name: string) => !ONLY || ONLY.includes(name)
/** wholly inside the window, so it is seen without scrolling, and nothing lies over it */
const inView = async (page: Page, l: Locator) => {
  const box = await l.first().boundingBox()
  const size = page.viewportSize()
  if (!box || !size || box.y < 0 || box.y + box.height > size.height) return false
  return l.first().evaluate((el) => {
    const r = el.getBoundingClientRect()
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return !!top && (el.contains(top) || top.contains(el))
  })
}
const POPUP = { width: 400, height: 600 }
const WIDE = { width: 1300, height: 900 }
const open = async (path: string, size = POPUP) => {
  const page = await ctx.newPage()
  await page.setViewportSize(size)
  await page.goto(path.startsWith("https") ? path : url(path))
  return page
}
const swapTo = async (name: string, amount: string) => {
  const page = await open("popup.html#/portfolio")
  await page.waitForTimeout(6000)
  await page.getByRole("button", { name: "Swap", exact: true }).first().click()
  const modal = page.locator("#swap-modal")
  for (const [i, token] of [
    [0, "SILT"],
    [1, name],
  ] as const) {
    await modal.locator("button[aria-haspopup=dialog]").nth(i).click()
    const row = page.locator("#swap-modal-token-picker").getByTestId("token-picker-row")
    await row.first().waitFor()
    await page.locator("#swap-modal-token-picker").getByPlaceholder("Search by token").fill(token)
    await page.waitForTimeout(600) // the rows change places after typing: a click at once hits another one
    await row.getByTestId("picker-token-name").getByText(token, { exact: true }).first().click()
    await page.waitForTimeout(800)
    const chosen = await modal.locator("button[aria-haspopup=dialog]").nth(i).innerText()
    wallet.check(
      `picker: ${token} was chosen`,
      chosen.startsWith(token),
      chosen.replace(/\n/g, " ")
    )
  }
  await modal.locator("#swap-amount-input").fill(amount)
  await page.waitForTimeout(4000)
  return { page, modal, review: modal.getByRole("button", { name: "Review", exact: true }) }
}

try {
  await fund(wallet.check, own, 2)

  if (want("rows")) {
    await sendOrStop(check, "some SN4 alpha", funder, transferAlpha(own, 4, 5_000_000n))
    for (const [name, page] of [
      ["popup", await open(`popup.html#/portfolio/tokens?account=${own}`)],
      ["dashboard", await open(`dashboard.html#/portfolio/tokens?account=${own}`, WIDE)],
    ] as const) {
      await page.getByText("1 ORCA = ").first().waitFor({ timeout: 60_000 })
      await page.getByText("1 SN4 = ").first().waitFor()
      await page.mouse.move(5, 5)
      await page.waitForTimeout(6000)
      await shot(page, `rows-${name}`)
      const text = (await page.locator("body").innerText()).replace(/[\s\u200e]+/g, " ")
      check(`rows: ${name}, the ticker and number`, text.includes("ORCA (SN2)"))
      const at = text.indexOf("≈")
      check(
        `rows: ${name}, the value`,
        /ORCA\s*≈\s*[\d.]+\s*SILT/.test(text),
        text.slice(at - 60, at + 40)
      )
      await page.close()
    }
    for (const [name, route] of [
      ["subnets", "dashboard.html#/bittensor/subnets"],
      ["subnet", "dashboard.html#/bittensor/subnets/4"],
      ["asset", "dashboard.html#/portfolio/tokens/SN4"],
    ]) {
      const page = await open(route, { width: 1440, height: 900 })
      await page.waitForTimeout(9000)
      await shot(page, `rows-${name}`)
      await page.close()
    }
  }

  if (want("W-01")) {
    const page = await open("dashboard.html#/portfolio/tokens", WIDE)
    await page.getByRole("button", { name: "Receive" }).first().click()
    await page.waitForTimeout(2500)
    const name = page.locator("#copy-address-modal").getByText(/^My audit account/)
    // one account: the window may open on its code at once
    if (await name.count())
      await name
        .first()
        .locator("xpath=ancestor::div[.//button][1]")
        .locator("button")
        .first()
        .click()
    const qr = page.locator("img[src^='blob:']").last()
    await qr.waitFor()
    await page.waitForTimeout(1500)
    await shot(page, "W-01")
    const png = (await qr.screenshot()).toString("base64")
    const read = await page.evaluate(async (data) => {
      const D = (window as any).BarcodeDetector
      if (!D) return "no reader in this browser"
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const [code] = await new D({ formats: ["qr_code"] }).detect(image)
      return code?.rawValue ?? "unreadable"
    }, png)
    check("W-01: the QR code reads as a silt_ address", /^silt_[\w-]{99}$/.test(read), read)
    await page.close()
  }

  if (want("W-02")) {
    const page = await open(`https://testnet.siltapp.io/#account/${own}`, WIDE)
    await page.waitForTimeout(8000)
    await shot(page, "W-02")
    const text = await page.locator("main, body").first().innerText()
    check("W-02: the explorer link opens the account", text.includes(own.slice(0, 5)), page.url())
    await page.close()
  }

  if (want("W-03")) {
    const { page, modal, review } = await swapTo("SN4", "1")
    const box = modal.locator("input[type=checkbox]")
    await shot(page, "W-03")
    const asks = !(await review.isEnabled())
    if (!asks) console.log("GAP  W-03: the price is close to the last trade, so nothing is asked")
    else {
      const label = modal.locator("label", { has: page.locator("input[type=checkbox]") })
      check("W-03: the box to tick is in view", await inView(page, label))
      await box.check()
      await page.waitForTimeout(1000)
      check("W-03: ticked, it can be reviewed", await review.isEnabled())
    }
    await review.click()
    await modal.getByTestId("review").waitFor()
    await modal.getByTestId("review-total").waitFor()
    await shot(page, "W-05")
    for (const id of ["review-fee", "review-deposit", "review-total"])
      check(`W-05: ${id} is in view`, await inView(page, modal.getByTestId(id)))
    console.log(`     ${(await modal.innerText()).replace(/\n+/g, " | ")}`)
    await page.close()
  }

  if (want("W-04")) {
    const best = (await orderBook(client, 2)).asks[0].price
    for (const i of [0, 1, 2, 3])
      await sendOrStop(
        check,
        `own sell order ${i + 1}`,
        kp,
        placeOffer({
          netuid: 2,
          side: "Sell",
          amount: 20_000_000n,
          price: { n: Math.round((best.n / best.d) * (1.002 + i / 1000) * 1e6), d: 1e6 },
          rest: true,
        })
      )
    console.log(`     ${(await offersOf(client, own)).length} own orders are open`)
    const { page, modal, review } = await swapTo("ORCA", "2")
    const text = /It may reach \d+ of your sell orders/
    const one = modal.getByText(text)
    if (await one.count()) {
      check("W-04: one warning for all own orders", (await one.count()) === 1)
      await modal.getByText("Show orders").click()
      await one.scrollIntoViewIfNeeded()
      await shot(page, "W-04-form")
      check("W-04: and a list", (await modal.getByTestId("own-orders").innerText()).includes("#"))
    } else console.log("GAP  W-04: the swap doesn't reach the own orders now")
    const box = modal.locator("input[type=checkbox]")
    if ((await box.count()) && !(await review.isEnabled())) await box.check()
    await review.click()
    await modal.getByTestId("review-total").waitFor()
    await shot(page, "W-04-review")
    await page.close()

    const panel = await open("dashboard.html#/bittensor/subnets/2", { width: 1440, height: 900 })
    await panel.getByTestId("panel-amount").fill("2")
    await panel.waitForTimeout(4000)
    await shot(panel, "W-04-panel")
    await panel.close()

    const orders = await open("popup.html#/portfolio")
    await orders.waitForTimeout(6000)
    await orders.getByRole("button", { name: "Swap", exact: true }).first().click()
    const m = orders.locator("#swap-modal")
    await m
      .getByText(/open orders/i)
      .first()
      .click()
    await orders.getByTestId("open-order").first().waitFor()
    // the subnets' names come a moment later; until then the order says SN2
    await orders.getByTestId("open-order").filter({ hasText: "ORCA" }).first().waitFor()
    await orders.getByTestId("open-order").first().getByRole("button", { name: "Cancel" }).click()
    const details = orders.getByTestId("review").first()
    await details.getByText("Not filled yet").waitFor()
    await orders.getByTestId("review-total").or(orders.getByTestId("review-fee")).first().waitFor()
    await shot(orders, "W-08")
    const said = (await details.innerText()).replace(/\n+/g, " | ")
    check(
      "W-08: the review says which order",
      /Sells ORCA.*1 ORCA (\(SN2\) )?= [\d.]+ SILT/.test(said),
      said
    )
    const had = (await offersOf(client, own)).length
    await orders.locator("button:not([disabled])", { hasText: /^Cancel order$/ }).click()
    await orders
      .getByText(/block #/)
      .first()
      .waitFor({ timeout: 90_000 })
    check("W-08: and cancels it", (await offersOf(client, own)).length === had - 1)
    await orders.close()
  }

  if (want("W-06")) {
    const page = await open("dashboard.html#/portfolio", WIDE)
    const found = page.locator('button[aria-label="Stake"]:not([disabled])').first()
    for (let i = 0; i < 20 && !(await found.isVisible()); i++) {
      await page.mouse.move(5, 5)
      await page.getByText("Silt", { exact: true }).last().hover()
      await page.waitForTimeout(1500)
    }
    await found.dispatchEvent("click")
    await page.locator("input[inputmode=decimal]").first().fill("1")
    await page.getByRole("button", { name: "Select validator" }).click()
    const named = page.getByTestId("validator-row").filter({ hasText: /Genesis/ })
    await page.getByTestId("validator-row").first().waitFor()
    await page.waitForTimeout(2000)
    await named.first().click()
    await page.waitForTimeout(3000)
    await shot(page, "W-06-form")
    check(
      "W-06: the form names the validator",
      await page
        .getByText(/Genesis/)
        .last()
        .isVisible()
    )
    await page.getByRole("button", { name: "Review", exact: true }).click()
    await page.getByTestId("review-total").waitFor()
    await shot(page, "W-06-review")
    check(
      "W-06: so does the review",
      await page
        .getByText(/Genesis/)
        .last()
        .isVisible()
    )
    await page.close()
  }

  if (want("W-07")) {
    const page = await ctx.newPage()
    await page.addInitScript(() => {
      const send = WebSocket.prototype.send
      WebSocket.prototype.send = function (data) {
        if (!String(data).includes("author_submit")) return send.call(this, data)
        const { id } = JSON.parse(String(data))
        const error = {
          code: 1010,
          message: "Invalid Transaction",
          data: "Inability to pay some fees (e.g. account balance too low)",
        }
        const answer = JSON.stringify({ jsonrpc: "2.0", id, error })
        setTimeout(() => this.dispatchEvent(new MessageEvent("message", { data: answer })), 300)
      }
    })
    await page.setViewportSize(POPUP)
    await page.goto(url(`popup.html#/send?from=${own}`))
    await page.getByTestId("picker-token-name").getByText("SILT", { exact: true }).first().click()
    await page.getByPlaceholder("Enter address").fill(funder.ss58Address)
    await page.waitForTimeout(1500)
    await page.keyboard.press("Enter")
    await page.locator("input").first().fill("0.5")
    await page.locator("[data-testid=component-review-button]:not([disabled])").click()
    await page.locator("[data-testid=confirm-and-sign]:not([disabled])").click()
    const says = page.getByText("Not enough free SILT to pay the fee.", { exact: false })
    await says.first().waitFor()
    await shot(page, "W-07")
    check("W-07: plain words", (await page.getByText("Inability").count()) === 0)
    await page.close()
  }

  if (want("W-09")) {
    const page = await open("dashboard.html#/bittensor/subnets", WIDE)
    await page.getByRole("button", { name: "Register a subnet" }).click()
    await page.getByText("Price now").waitFor()
    await page.waitForTimeout(4000)
    await shot(page, "W-09")
    const early = page.getByTestId("registration-early")
    if (await early.count()) {
      const said = await early.innerText()
      check("W-09: it says when, once", /about .*\d:\d\d/.test(said), said)
      const cut = await early.evaluate((e) => e.scrollWidth > e.clientWidth)
      check("W-09: and the time isn't cut off", !cut, said)
    } else console.log("GAP  W-09: a registration is allowed now")
    await page.close()
  }

  if (want("W-10")) {
    const page = await open("dashboard.html#/accounts/add", WIDE)
    await page.getByText("New Silt account").click()
    await page.locator("input[type=text]").first().fill("Second")
    await page.getByRole("button", { name: "Create", exact: true }).click()
    await page
      .getByTestId("mnemonic-acknowledge-button")
      .or(page.getByText("New recovery words"))
      .first()
      .waitFor()
    const ack = page.getByTestId("mnemonic-acknowledge-button")
    if (await ack.count()) await ack.click()
    await page.getByText("New recovery words").waitFor()
    await page.waitForTimeout(800)
    await page.screenshot({
      path: `${process.env.SHOTS}/W-10.png`,
      mask: [page.locator("span.notranslate")],
      maskColor: "#444444",
    })
    const text = await page.getByText(/^Your recovery words give/).boundingBox()
    const words = await page.locator("div.group:has(span.notranslate)").boundingBox()
    const gap = words && text ? words.y - text.y - text.height : 0
    check("W-10: space above the words", gap >= 12, `${gap} px`)
    await page.close()
  }
} catch (e) {
  for (const [i, p] of ctx.pages().entries()) await shot(p, `stopped-${i}`).catch(() => {})
  check("it ran to the end", false, String(e).slice(0, 400))
} finally {
  for (const o of await offersOf(client, own)) {
    const { cancelOffer } = await import("./lib/calls.ts")
    await sendOrStop(check, `give back: order #${o.id}`, kp, cancelOffer(o.id))
  }
  await giveBack(check, account)
  const failed = await finish()
  client.close()
  console.log(`\n${failed} failed`)
  process.exit(failed ? 1 : 0)
}
