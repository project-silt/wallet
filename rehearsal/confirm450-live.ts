// 4.5.0 section A, live (W7's release condition): the second Confirm step in the built extension,
// on the testnet, with the step ON as a new wallet has it. A throwaway account gets 0.3 SILT, then:
//   1. Settings: "Confirm every transaction twice" is on; turning it off asks; "Keep it on" keeps it.
//   2. A send: the review, then the Confirm step naming the send. Enter goes back and nothing
//      reaches the chain; Confirm sends it, and the receiver gets exactly 0.05 SILT.
//   3. Settings: turned off (after its question), the next send signs straight from the review,
//      and the unseen-address stop still shows first.
// Everything goes back to the funder.
//
//   CHROMIUM=… EP=wss://testnet-rpc.siltnetwork.org FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=dir
//     EXT=dir [SHOTS=dir] node --experimental-strip-types confirm450-live.ts
import { randomBytes } from "node:crypto"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { giveBack, makeAccount, sendOrStop } from "./account42.ts"
import { CryptoType, client, funder, Keypair } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { siltBalance } from "./lib/reads.ts"
import { openWallet } from "./wallet.ts"

const SEND = 50_000_000n
const wallet = await openWallet("confirm450-live", undefined, undefined, { confirmStep: true })
const { ctx, url, shot, check, finish } = wallet
const account = await makeAccount(wallet, "Confirm step")
const { own } = account
const newKey = () => Keypair.fromSeed(new Uint8Array(randomBytes(32)), CryptoType.MlDsa65Fixed)
// a second receiver for part 3, so the unseen-address stop has an unseen address to stop at
const receivers = [newKey(), newKey()]
let to: string = receivers[0].ss58Address

const appears = (l: ReturnType<Page["locator"]>, timeout = 45_000) =>
  l.waitFor({ timeout }).then(
    () => true,
    () => false
  )
const freeOf = async (a: string) => (await siltBalance(client, a)).free
const settingNow = async () =>
  (
    (await ctx.serviceWorkers()[0].evaluate(() => chrome.storage.local.get("settings"))) as {
      settings?: { confirmEveryTransaction?: boolean }
    }
  ).settings?.confirmEveryTransaction

/** The send review for SEND to the receiver, past the unseen-address stop. */
const review = async (page: Page, tag: string) => {
  await page.goto(url("popup.html?embedded#/portfolio"))
  await page.evaluate(
    (q) => {
      location.hash = `/send/confirm?${q}`
    },
    String(
      new URLSearchParams({
        from: own,
        tokenId: "testnet:substrate-native",
        to,
        amount: String(SEND),
      })
    )
  )
  const stop = page.getByTestId("unknown-recipient")
  const sawStop = await appears(stop, 30_000)
  if (sawStop) {
    await stop.getByText(/I've checked this address/).click()
    await stop.getByRole("button", { name: "Continue" }).click()
  }
  const sign = page.locator("[data-testid=confirm-and-sign]:not([disabled])")
  check(`${tag}: the review is ready`, await appears(sign, 60_000))
  await shot(page, `${tag}-review`)
  return { sign, sawStop }
}

const settings = async () => {
  const page = await ctx.newPage()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(url("dashboard.html#/settings/general"))
  const toggle = page.getByTestId("confirm-twice-toggle")
  await toggle.waitFor({ timeout: 30_000 })
  return { page, toggle }
}

try {
  // ---- setup, through the script's own chain client ----
  await sendOrStop(check, "fund it with 0.3 SILT", funder, transferSilt(own, 300_000_000n))

  // ---- 1. the setting: on, and turning it off asks ----
  {
    const { page, toggle } = await settings()
    check('"Confirm every transaction twice" is on in a new wallet', await toggle.isChecked())
    check("nothing was written: on is the default", (await settingNow()) !== false)
    await toggle.click({ force: true })
    const ask = page.getByTestId("confirm-twice-off")
    check("turning it off asks first", await appears(ask, 10_000))
    await shot(page, "1-turn-off-asks")
    await page.getByRole("button", { name: "Keep it on" }).click()
    await page.waitForTimeout(500)
    check('"Keep it on" keeps it on', (await toggle.isChecked()) && (await settingNow()) !== false)
    await page.close()
  }

  // ---- 2. a send with the step on ----
  let page = await ctx.newPage()
  await page.setViewportSize({ width: 400, height: 600 })
  {
    const { sign } = await review(page, "2")
    const nonce0 = await client.nonce(own)
    await sign.click()
    const step = page.getByTestId("confirm-step")
    check("after the review, the Confirm step", await appears(step, 10_000))
    const text = (await step.innerText()).replace(/\s+/g, " ")
    await shot(page, "2-confirm-step")
    check("it names the send: 0.05 SILT to the receiver", /Send 0\.05 SILT/.test(text), text)
    const what = page.getByTestId("confirm-step-what")
    const box = await what.boundingBox()
    check(
      "the receiver's address wraps inside the screen",
      !!box && box.x >= 0 && box.x + box.width <= 400,
      JSON.stringify(box)
    )
    check(
      "Back has the focus",
      await page.evaluate(() => document.activeElement?.textContent?.trim() === "Back")
    )
    await page.keyboard.press("Enter")
    check(
      "Enter goes back",
      await step.waitFor({ state: "hidden", timeout: 5_000 }).then(
        () => true,
        () => false
      )
    )
    await page.waitForTimeout(8000)
    check("nothing reached the chain after Back", (await client.nonce(own)) === nonce0)
    check("the receiver has nothing yet", (await freeOf(to)) === 0n)

    await sign.click()
    check("signing again asks again", await appears(step, 10_000))
    await step.getByTestId("confirm-step-confirm").click()
    const done = await appears(
      page.locator("[data-testid=tx-progress][data-status=success]"),
      120_000
    )
    await shot(page, "2-done")
    check("Confirm sends it: the wallet says Success", done)
    let got = await freeOf(to)
    for (let i = 0; i < 20 && got === 0n; i++) {
      await new Promise((r) => setTimeout(r, 3000))
      got = await freeOf(to)
    }
    check("the receiver holds exactly 0.05 SILT", got === SEND, String(got))
  }

  // ---- 3. turned off, after its question: straight from the review, guards still first ----
  {
    const { page: s, toggle } = await settings()
    await toggle.click({ force: true })
    await s.getByTestId("confirm-twice-off-yes").click()
    await s.waitForTimeout(500)
    check("turned off after confirming", (await settingNow()) === false)
    await s.close()
    await page.close()
    to = receivers[1].ss58Address
    page = await ctx.newPage()
    await page.setViewportSize({ width: 400, height: 600 })
    const { sign, sawStop } = await review(page, "3")
    check("with the step off, the unseen-address stop still shows first", sawStop)
    const before = await freeOf(to)
    await sign.click()
    check(
      "no Confirm step: it signs straight from the review",
      !(await appears(page.getByTestId("confirm-step"), 3_000))
    )
    const done = await appears(
      page.locator("[data-testid=tx-progress][data-status=success]"),
      120_000
    )
    check("the second send succeeds", done)
    let got = await freeOf(to)
    for (let i = 0; i < 20 && got === before; i++) {
      await new Promise((r) => setTimeout(r, 3000))
      got = await freeOf(to)
    }
    check("the second receiver got 0.05 SILT", got - before === SEND, String(got - before))
    const { page: s2, toggle: t2 } = await settings()
    await t2.click({ force: true })
    await s2.waitForTimeout(500)
    check(
      "turning it back on asks nothing",
      (await settingNow()) === true && !(await s2.getByTestId("confirm-twice-off").isVisible())
    )
    await s2.close()
  }
  await page.close()
} finally {
  // ---- everything back to the funder ----
  for (const r of receivers)
    try {
      if ((await freeOf(r.ss58Address)) > 0n)
        await giveBack(check, { own: r.ss58Address, kp: r, file: "" }, true)
    } catch (e) {
      check("give back a receiver's SILT", false, String(e))
    }
  await giveBack(check, account)
}
process.exit((await finish()) ? 1 : 0)
