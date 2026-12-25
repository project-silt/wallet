// 4.5.0, BH-1/BH-2 (W7's release condition, Dec 23): every amount field of the built wallet takes
// the one rule. The parser's unit tests can't prove each real field uses it, so this types into each
// field, as a person does, on the testnet with a throwaway account:
//   - "0,5", "1 000", "1e3" and "-1": each is refused with the standard message, the text stays as
//     typed, and the button that goes on is off;
//   - then "0.5" (SILT staking: "1", the chain's least stake) reaches the review and the Confirm
//     step, and Back leaves it with nothing signed.
// The fields, from the code (every user of ui/silt/amountText.ts, and every inputMode=decimal):
//   Send (AmountEdit): SILT, free SN8, staked SN8; Swap (InputFromAmount): the amount, "Now, best
//   price" and "At my price"; its limit price (SwapOrderDetails); the subnet page's Buy and Sell
//   (SwapTabShared); a subnet's Stake and Unstake (BittensorBondFormBase); SILT staking (BondForm).
//   There is no move-stake form of the wallet's own: moving stake is a site's call, with the site's
//   amount (WALLET-DAPP-API.md).
// Signs nothing in the wallet. The funder and the throwaway account are read (nonce, SILT, every
// subnet position) after the setup and after the fields: both must be unchanged. Everything then
// goes back to the funder.
//
//   CHROMIUM=… EP=wss://testnet-rpc.siltnetwork.org FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=dir
//     EXT=dir [SHOTS=dir] node fields450.ts

import type { Locator, Page } from "../node_modules/playwright-core/index.mjs"
import { giveBack, makeAccount, sendOrStop } from "./account42.ts"
import { client, funder } from "./devtx.ts"
import { stakeAlpha, transferAlpha, transferSilt } from "./lib/calls.ts"
import { alphaPositions, siltBalance, subnetHotkeys } from "./lib/reads.ts"
import { openWallet } from "./wallet.ts"

const NETUID = Number(process.env.NETUID ?? 8)
const SN = `SN${NETUID}`
const HELP = "Use digits and one point only, like 0.5. No commas, spaces or signs."
const BAD = ["0,5", "1 000", "1e3", "-1"]
const VALID = "0.5"
const wallet = await openWallet("fields450", undefined, undefined, { confirmStep: true })
const { ctx, url, shot, check, finish } = wallet
const account = await makeAccount(wallet, "Amount fields")
const { own, kp } = account
const to: string = funder.ss58Address

/** Nonce, SILT and every subnet position of an address, as one comparable line. */
const state = async (a: string) => {
  const b = await siltBalance(client, a)
  const p = (await alphaPositions(client, a))
    .map((x) => `${x.netuid}:${x.free}/${x.staked.map((s) => s.amount).join("+")}`)
    .join(" ")
  return `nonce ${b.nonce}, SILT free ${b.free} held ${b.reserved}, positions ${p || "none"}`
}
const appears = (l: Locator, timeout = 45_000) =>
  l.waitFor({ timeout }).then(
    () => true,
    () => false
  )
/** As a person types: the field emptied, then key by key. */
const type = async (field: Locator, text: string) => {
  await field.fill("")
  await field.pressSequentially(text, { delay: 40 })
}

type Form = {
  page: Page
  /** the amount field */
  field: Locator
  /** the button that goes on from the form */
  next: Locator
  /** where the form's message shows */
  scope: Locator
  /** from the form, once "0.5" is in: to the review, and its button that signs */
  toReview: () => Promise<Locator>
  /** what the Confirm step must say, when it matters */
  says?: RegExp
  /** the good amount, when the chain asks for more than 0.5 */
  valid?: string
}

const fields: [string, () => Promise<Form>][] = []

// ---- Send ----
const send = (choice?: RegExp) => async (): Promise<Form> => {
  const page = await ctx.newPage()
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto(url("popup.html?embedded#/portfolio"))
  const tokenId = choice ? `testnet:substrate-dtao:${NETUID}` : "testnet:substrate-native"
  await page.evaluate(
    (q) => {
      location.hash = `/send/to?${q}`
    },
    String(new URLSearchParams({ from: own, tokenId }))
  )
  await page.getByPlaceholder("Enter address").fill(to)
  await page.waitForTimeout(1500)
  await page.keyboard.press("Enter")
  if (choice) {
    const from = page.getByTestId("send-from")
    await from.waitFor({ timeout: 60_000 })
    if (!choice.test((await from.innerText()).replace(/\s+/g, " "))) {
      await from.getByRole("button").first().click()
      await page.getByRole("option").filter({ hasText: choice }).first().click()
    }
  }
  const field = page.locator("input[inputmode=decimal]").first()
  await field.waitFor({ timeout: 60_000 })
  return {
    page,
    field,
    says: choice && (choice.test("Staked behind") ? /staked behind/ : /^(?!.*staked behind)/),
    next: page.getByTestId("component-review-button"),
    scope: page.locator("body"),
    toReview: async () => {
      await page.locator("[data-testid=component-review-button]:not([disabled])").click()
      const stop = page.getByTestId("unknown-recipient")
      if (await appears(stop, 8_000)) {
        await stop.getByText(/I've checked this address/).click()
        await stop.getByRole("button", { name: "Continue" }).click()
      }
      const sign = page.locator("[data-testid=confirm-and-sign]:not([disabled])")
      await sign.waitFor({ timeout: 60_000 })
      return sign
    },
  }
}
fields.push(["Send SILT", send()])
fields.push([`Send ${SN}, not staked`, send(/^(?!.*Staked behind)/)])
fields.push([`Send ${SN}, staked`, send(/Staked behind/)])

// ---- Swap ----
const swap = (limit: boolean) => async (): Promise<Form> => {
  const page = await ctx.newPage()
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto(url("popup.html#/portfolio"))
  await page.waitForTimeout(6000)
  const modal = page.locator("#swap-modal")
  await page.getByRole("button", { name: "Swap", exact: true }).first().click()
  await modal.getByText("Select token").first().waitFor()
  for (const [n, name] of [
    [0, "SILT"],
    [1, SN],
  ] as const) {
    await modal.locator("button[aria-haspopup=dialog]").nth(n).click()
    const picker = page.locator("#swap-modal-token-picker")
    await picker.getByTestId("token-picker-row").first().waitFor()
    await picker.getByPlaceholder("Search by token").fill(name)
    await page.waitForTimeout(600)
    await picker.getByTestId("picker-token-name").getByText(name, { exact: true }).first().click()
    await page.waitForTimeout(800)
  }
  if (limit) {
    await modal.getByText(/^at my price$/i).click()
    await page.waitForTimeout(800)
  }
  const amount = modal.locator("#swap-amount-input")
  const review = modal.getByRole("button", { name: "Review", exact: true })
  const toReview = async () => {
    const box = modal.locator("input[type=checkbox]")
    for (let i = 0; i < 20; i++) {
      if ((await box.count()) && !(await box.isChecked())) await box.check()
      if (await review.isEnabled()) {
        await review.click({ timeout: 2_000 }).catch(() => {})
        if (await appears(modal.getByTestId("review"), 8_000)) break
      }
      await page.waitForTimeout(1_000)
    }
    const sign = modal.locator("button:not([disabled])", { hasText: /^(Swap|Place order)$/ })
    await sign.waitFor({ timeout: 30_000 })
    return sign
  }
  if (!limit) return { page, field: amount, next: review, scope: modal, toReview }
  // the limit price: the amount is a good one, so only the price can be wrong
  await type(amount, VALID)
  await page.waitForTimeout(1500)
  return { page, field: modal.locator("#swap-limit-input"), next: review, scope: modal, toReview }
}
fields.push(["Swap, Now best price: the amount", swap(false)])
fields.push(["Swap, At my price: the limit price", swap(true)])
fields.push([
  "Swap, At my price: the amount",
  async () => {
    const f = await swap(true)()
    // the price is a good one (well under the market, so it waits), the amount is the field
    await type(f.field, "0.001")
    return { ...f, field: f.scope.locator("#swap-amount-input") }
  },
])

// ---- the subnet page's Buy and Sell ----
const panelTab = (tab: "Buy" | "Sell") => async (): Promise<Form> => {
  const page = await ctx.newPage()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(url(`dashboard.html#/bittensor/subnets/${NETUID}`))
  await page.getByRole("tab", { name: "My positions" }).waitFor({ timeout: 60_000 })
  await page.getByRole("tab", { name: tab, exact: true }).click()
  const panel = page.locator(`#tao-swap-${tab.toLowerCase()}-tab`)
  await panel.waitFor()
  await page.waitForTimeout(5000)
  const modal = page.locator("#tao-swap-confirm-modal")
  const next = panel.getByRole("button", { name: tab, exact: true })
  return {
    page,
    field: panel.getByTestId("panel-amount"),
    next,
    scope: panel,
    toReview: async () => {
      await next.click()
      await modal.getByTestId("review").waitFor({ timeout: 60_000 })
      const sign = modal.locator("button:not([disabled])", { hasText: new RegExp(`^${tab}$`) })
      await sign.waitFor({ timeout: 30_000 })
      return sign
    },
  }
}
fields.push([`${SN} page: Buy`, panelTab("Buy")])
fields.push([`${SN} page: Sell`, panelTab("Sell")])

// ---- a subnet's Stake and Unstake ----
const alphaStake = (label: "Stake" | "Unstake") => async (): Promise<Form> => {
  const page = await ctx.newPage()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(url(`dashboard.html#/bittensor/subnets/${NETUID}`))
  await page
    .getByRole("tab", { name: /positions/i })
    .first()
    .click({ timeout: 60_000 })
  await page.waitForTimeout(6000)
  await page.getByRole("button", { name: label, exact: true }).last().click()
  await page.waitForTimeout(2500)
  // a validator first, so only the amount can keep Review off
  const validator = page.getByRole("button", { name: /^(Validator|5\w+…|Silt Testnet)$/ })
  if (label === "Stake" && (await validator.count())) {
    await validator.first().click()
    await page.waitForTimeout(1500)
    await page.getByTestId("token-picker-row").first().click()
    await page.waitForTimeout(800)
  }
  const next = page.getByRole("button", { name: /^review$/i }).last()
  return {
    page,
    field: page.locator("input[inputmode=decimal]").last(),
    next,
    scope: page.locator("body"),
    toReview: async () => {
      await next.click()
      await page.getByTestId("review-details").waitFor({ timeout: 60_000 })
      // the review's own button, not the positions' one behind it
      const sign = page
        .getByTestId("review-details")
        .locator(
          `xpath=ancestor::*[.//button[normalize-space()='${label}']][1]//button[normalize-space()='${label}' and not(@disabled)]`
        )
      await sign.waitFor({ timeout: 30_000 })
      return sign
    },
  }
}
fields.push([`${SN}: Stake`, alphaStake("Stake")])
fields.push([`${SN}: Unstake`, alphaStake("Unstake")])

// ---- SILT staking ----
fields.push([
  "Stake SILT",
  async () => {
    const page = await ctx.newPage()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(url("dashboard.html#/portfolio/tokens/SILT"))
    await page.waitForTimeout(6000)
    await page
      .locator(
        'button[aria-label="Stake"]:not([disabled]), button:has-text("Stake"), div.items-center.justify-end > div > button'
      )
      .first()
      .click()
    const dialog = page.locator("#StakingModalDialog")
    const field = dialog.locator("input[inputmode=decimal]").first()
    await field.waitFor({ timeout: 30_000 })
    // a validator first, so only the amount can keep Review off
    await dialog.getByRole("button", { name: "Select validator" }).click()
    const rows = page.getByTestId("validator-row")
    await rows.first().waitFor({ timeout: 30_000 })
    await rows
      .filter({ hasText: /Active/ })
      .first()
      .click()
    await page.waitForTimeout(1500)
    const next = dialog.getByRole("button", { name: /^review$/i })
    return {
      page,
      field,
      next,
      // the chain's least stake is 1 SILT ("Stake at least 1 SILT"), so 0.5 can't be reviewed
      valid: "1",
      scope: dialog,
      toReview: async () => {
        await page.mouse.move(2, 2)
        await next.click()
        await page.getByTestId("review-details").waitFor({ timeout: 60_000 })
        const sign = page.locator("[data-testid=confirm-and-sign]:not([disabled])")
        await sign.waitFor({ timeout: 60_000 })
        return sign
      },
    }
  },
])

let funderBefore = ""
let ownBefore = ""
try {
  // ---- setup, through the script's own chain client ----
  const [{ hotkey }] = await subnetHotkeys(client, NETUID)
  check(`a validator on ${SN}`, !!hotkey, hotkey)
  await sendOrStop(check, "fund it with 3 SILT", funder, transferSilt(own, 3_000_000_000n))
  await sendOrStop(check, `give it 1.2 ${SN}`, funder, transferAlpha(own, NETUID, 1_200_000_000n))
  await sendOrStop(check, `it stakes 0.6 ${SN}`, kp, stakeAlpha(hotkey, NETUID, 600_000_000n))
  await new Promise((r) => setTimeout(r, 12_000))
  funderBefore = await state(funder.ss58Address)
  ownBefore = await state(own)
  console.log(`     funder before: ${funderBefore}`)
  console.log(`     account before: ${ownBefore}`)
  console.log(`     fields: ${fields.map(([n]) => n).join("; ")}`)

  // ---- every field ----
  for (const [name, open] of fields) {
    console.log(`== ${name}`)
    const tag = name.replace(/\W+/g, "-").toLowerCase()
    let page: Page | undefined
    try {
      const form = await open()
      page = form.page
      for (const bad of BAD) {
        await type(form.field, bad)
        await page.waitForTimeout(1200)
        const kept = await form.field.inputValue()
        const said = await form.scope
          .getByText(HELP)
          .first()
          .isVisible()
          .catch(() => false)
        const off = await form.next.isDisabled().catch(() => false)
        check(
          `${name}: "${bad}" is refused with the message, kept as typed, and goes no further`,
          said && kept === bad && off,
          `message ${said}, field "${kept}", button off ${off}`
        )
        if (!(said && kept === bad && off)) await shot(page, `${tag}-${bad.replace(/\W/g, "_")}`)
      }
      const valid = form.valid ?? VALID
      await type(form.field, valid)
      await page.waitForTimeout(2500)
      check(
        `${name}: "${valid}" brings no message`,
        !(await form.scope
          .getByText(HELP)
          .first()
          .isVisible()
          .catch(() => false))
      )
      const sign = await form.toReview()
      await shot(page, `${tag}-review`)
      const nonce0 = (await siltBalance(client, own)).nonce
      await sign.click()
      const step = page.getByTestId("confirm-step")
      const asked = await appears(step, 15_000)
      check(`${name}: the review's button brings the Confirm step`, asked)
      if (asked) {
        const text = (await step.innerText()).replace(/\s+/g, " ")
        console.log(`     ${text}`)
        if (form.says)
          check(`${name}: the Confirm step says ${form.says.source}`, form.says.test(text))
        await shot(page, `${tag}-confirm-step`)
        await step.getByRole("button", { name: "Back", exact: true }).click()
        check(
          `${name}: Back leaves it`,
          await step.waitFor({ state: "hidden", timeout: 5_000 }).then(
            () => true,
            () => false
          )
        )
      }
      await page.waitForTimeout(6000)
      check(`${name}: nothing signed`, (await siltBalance(client, own)).nonce === nonce0)
    } catch (e) {
      check(`${name}: the run`, false, String(e).split("\n")[0])
      if (page) await shot(page, `${tag}-stopped`).catch(() => {})
    }
    await page?.close().catch(() => {})
  }

  // ---- nothing moved ----
  await new Promise((r) => setTimeout(r, 12_000))
  const funderAfter = await state(funder.ss58Address)
  const ownAfter = await state(own)
  console.log(`     funder after:  ${funderAfter}`)
  console.log(`     account after:  ${ownAfter}`)
  check("the funder is as it was", funderAfter === funderBefore)
  check("the account is as it was", ownAfter === ownBefore)
} finally {
  await giveBack(check, account)
}
process.exit((await finish()) ? 1 : 0)
