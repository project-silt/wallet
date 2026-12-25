// The wallet goes to another network while a review is open, on every screen of 4.2 that signs. The
// review has to stay, say so and refuse to sign (audit MC-1). For Swap and the subnet panel it also
// changes right after Confirm: then the result has to show. Moves 0.4 SILT and 0.1 SILT of alpha
// from FUNDER_SEED and gives back the rest.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=dir [MARKET=2] [BROKEN=1 | OTHER=ws://…] [SHOTS=dir] node netchange42.ts
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { fund, giveBack, makeAccount } from "./account42.ts"
import { client, devSend, funder } from "./devtx.ts"
import { cancelOffer, transferSilt } from "./lib/calls.ts"
import { offersOf, siltBalance, subnets } from "./lib/reads.ts"
import { parseAmount } from "./lib/units.ts"
import { openRegisterSubnet, openWallet } from "./wallet.ts"

const MARKET = Number(process.env.MARKET ?? 2)
process.env.FUND ??= "0.4"
process.env.BUY ??= "0.1"
const wallet = await openWallet("netchange42")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const account = await makeAccount(wallet, "Trader")
const { own, tab: other } = account
await fund(check, own, MARKET)
// out of the way: a page of its own that only changes the network
await other.goto(url("dashboard.html#/settings/general"))

// the same chain by another address, so the wallet does connect; BROKEN=1: one it can't check
// OTHER=ws://…: another chain altogether, such as a local dev chain
const endpoint = process.env.OTHER ?? "wss://testnet-rpc.siltnetwork.org/?another"
const genesisOf = async (url: string): Promise<string> => {
  const answer = await fetch(url.replace(/^ws/, "http"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "chain_getBlockHash", params: [0] }),
  })
  return ((await answer.json()) as { result: string }).result
}
const genesis = process.env.BROKEN
  ? null
  : process.env.OTHER
    ? await genesisOf(process.env.OTHER)
    : await client.genesisHash()
console.log(`     the other network: ${endpoint}, genesis ${genesis ?? "not set"}`)
const change = () =>
  other.evaluate(
    ([endpoint, genesis]) =>
      (globalThis as any).chrome.storage.local.set({
        siltNetwork: {
          id: "custom",
          name: "Another network",
          endpoint,
          genesis,
        },
      }),
    [endpoint, genesis]
  )
// 4.4: with nothing saved a wallet is on mainnet, so "back" is the testnet as chosen at the start
const chosen = await other.evaluate(
  async () =>
    ((await (globalThis as any).chrome.storage.local.get("siltNetwork")) as any).siltNetwork
)
const back = () =>
  other.evaluate((n) => (globalThis as any).chrome.storage.local.set({ siltNetwork: n }), chosen)
const CHANGED = /moved to another network since this was prepared/

const open = async (path: string, size = { width: 1440, height: 1300 }) => {
  const page = await ctx.newPage()
  await page.setViewportSize(size)
  await page.goto(url(path))
  await page.waitForTimeout(5000)
  return page
}
const enabled = (page: Page, label: RegExp) =>
  page.locator("button:not([disabled])", { hasText: label })

/** The account's nonce on chain, and what the wallet noted as sent. */
const written = async () => {
  const { nonce } = await siltBalance(client, own)
  const notes = await other.evaluate(async () => {
    const all = await (globalThis as any).chrome.storage.local.get(["siltSent", "siltActivity"])
    return [
      Object.keys(all.siltSent ?? {}).length,
      Object.values(all.siltActivity ?? {}).flat().length,
    ].join("/")
  })
  return `nonce ${nonce}, notes ${notes}`
}

/** `to` opens a review. `label` is on the button that signs it. */
const during = async (
  name: string,
  label: RegExp,
  review: string,
  to: () => Promise<Page>,
  inside = "body"
) => {
  let page: Page | undefined
  try {
    page = await to()
    await page.locator(review).last().waitFor()
    await page.waitForTimeout(4000)
    const was = await written()
    console.log(`     ${name}: changing the network`)
    await change()
    await page.waitForTimeout(6000)
    await shot(page, `n42-${name}`)
    check(`${name}: the review stays`, (await page.locator(review).count()) > 0)
    check(`${name}: it says why it stops`, (await page.getByText(CHANGED).count()) > 0)
    const inView = await page
      .getByText(CHANGED)
      .last()
      .evaluate((e: any) => {
        const r = e.getBoundingClientRect()
        const at = (y: number) =>
          (globalThis as any).document.elementFromPoint(r.x + r.width / 2, y)
        return [r.top + 2, r.bottom - 2].every((y) => e.contains(at(y)) || at(y)?.contains(e))
      })
      .catch(() => false)
    check(`${name}: and the reason is in view, without scrolling`, inView)
    const within = page.locator(inside).last()
    const buttons = await within.locator("button:not([disabled])").allInnerTexts()
    check(`${name}: it can't be signed`, !buttons.some((b) => label.test(b.trim())), buttons.join())
    // Pressed all the same, disabled or not; then two blocks for anything that was sent to land.
    const pressed = await within.locator("button", { hasText: label }).evaluateAll((all) => {
      for (const b of all as HTMLButtonElement[]) {
        b.disabled = false
        b.click()
      }
      return all.length
    })
    await page.waitForTimeout(26_000)
    const now = await written()
    check(
      pressed
        ? `${name}: pressed anyway, nothing is signed or sent`
        : `${name}: no sign button is left, nothing is signed or sent`,
      now === was,
      `${was} → ${now}`
    )
  } catch (e) {
    check(name, false, (e as Error).message.slice(0, 300))
    if (page) await shot(page, `n42-${name}-failed`)
  }
  if (process.env.PROBE && page)
    console.log(await page.evaluate(() => ((globalThis as any).__probe ?? []).join("\n")))
  await back()
  await page?.close()
}
/** The same, right after Confirm. */
const after = async (
  name: string,
  label: RegExp,
  to: () => Promise<Page>,
  testId = "swap-progress",
  done = /block #/,
  inside = "body"
) => {
  let page: Page | undefined
  try {
    page = await to()
    // the Portfolio behind the window has a Swap button of its own
    const confirm = page
      .locator(inside)
      .locator("button:not([disabled])", { hasText: label })
      .last()
    await confirm.waitFor()
    await page.waitForTimeout(1000)
    await confirm.click()
    await page.getByTestId(testId).waitFor()
    await change()
    await page.getByTestId(testId).getByText(done).waitFor({ timeout: 60_000 })
    await page.waitForTimeout(3000)
    await shot(page, `n42-${name}`)
    console.log(`     ${(await page.getByTestId(testId).innerText()).replace(/\n+/g, " | ")}`)
    check(`${name}: the result shows`, true)
  } catch (e) {
    check(name, false, (e as Error).message.slice(0, 300))
    if (page) await shot(page, `n42-${name}-failed`)
  }
  if (process.env.PROBE && page)
    console.log(await page.evaluate(() => ((globalThis as any).__probe ?? []).join("\n")))
  await back()
  await page?.close()
}

const symbol = (await subnets(client)).find((x) => x.netuid === Number(MARKET))?.symbol ?? ""
const SUBNET = `dashboard.html#/bittensor/subnets/${MARKET}`
const swapIn = (path: string, size?: { width: number; height: number }) => async () => {
  const page = await open(path, size)
  const modal = page.locator("#swap-modal")
  await page.getByRole("button", { name: "Swap", exact: true }).first().click()
  await modal.getByText("Select token").first().waitFor()
  for (const [i, name] of ["SILT", symbol].entries()) {
    await modal.locator("button[aria-haspopup=dialog]").nth(i).click()
    const row = page.locator("#swap-modal-token-picker").getByTestId("token-picker-row")
    await row.getByText(name, { exact: true }).first().click()
    await page.waitForTimeout(800)
  }
  await modal.locator("#swap-amount-input").fill("0.05")
  await page.waitForTimeout(3000)
  await modal.getByRole("button", { name: "Review", exact: true }).click()
  return page
}
const POPUP = { width: 400, height: 600 }
const swap = swapIn("dashboard.html#/portfolio")
const popup = swapIn("popup.html#/portfolio", POPUP)
const panel = async () => {
  const page = await open(SUBNET)
  await page.getByTestId("panel-amount").fill("0.05")
  await page.waitForTimeout(3000)
  // when the order book moves in that moment, the wallet asks to look again: press it again
  for (let i = 0; i < 5; i++) {
    await page
      .locator("#tao-swap-buy-tab")
      .getByRole("button", { name: "Buy", exact: true })
      .click()
    const review = page.locator("#tao-swap-confirm-modal [data-testid=review]")
    const shown = await review.waitFor({ timeout: 10_000 }).then(
      () => true,
      () => false
    )
    if (shown) break
    const text = (await page.locator("#tao-swap-buy-tab").innerText()).replace(/\n+/g, " | ")
    console.log(`     no review yet: ${text.slice(0, 400)}`)
  }
  return page
}
const send = async () => {
  const page = await open(`popup.html#/send?from=${own}`, POPUP)
  await page.getByTestId("token-picker-row").first().click()
  await page.getByPlaceholder("Enter address").fill(funder.ss58Address)
  await page.waitForTimeout(1500)
  await page.keyboard.press("Enter")
  await page.locator("input").first().fill("0.01")
  await page.locator("[data-testid=component-review-button]:not([disabled])").click()
  return page
}
const stake = async () => {
  const page = await open(SUBNET)
  const row = page.getByTestId("subnet-position")
  await row.getByRole("button", { name: "Stake", exact: true }).first().click()
  await page.getByTestId("available-alpha").waitFor()
  await page.waitForTimeout(2000)
  await page.locator("[inputmode=decimal]").last().fill("0.03")
  await enabled(page, /^Review$/)
    .last()
    .click()
  return page
}
/** SILT staking: its details are longer than the window (audit RC-2) */
const nominate = async () => {
  await devSend(funder, transferSilt(own, parseAmount("1.1")))
  const page = await open("dashboard.html#/portfolio", { width: 1300, height: 900 })
  // shown while the pointer is on the row, which is drawn again when a balance arrives
  const found = page.locator('button[aria-label="Stake"]:not([disabled])').first()
  for (let i = 0; i < 20 && !(await found.isVisible()); i++) {
    await page.mouse.move(5, 5)
    await page.getByText("Silt network", { exact: true }).last().hover()
    await page.waitForTimeout(1500)
  }
  // the row's own tooltip can lie over it
  await found.dispatchEvent("click")
  await page.locator("input[inputmode=decimal]").first().fill("1", { timeout: 30_000 })
  await page.getByRole("button", { name: "Select validator" }).click()
  await page.getByTestId("validator-row").first().click({ timeout: 30_000 })
  await page.waitForTimeout(3000)
  await page.getByRole("button", { name: "Review", exact: true }).click()
  return page
}
const register = async () => {
  const page = await open("dashboard.html#/bittensor/subnets")
  await openRegisterSubnet(page, url)
  await page.getByText("Price now").waitFor()
  await enabled(page, /^Review$/)
    .last()
    .click()
  return page
}

const only = process.env.ONLY?.split(",")
const want = (name: string) => !only || only.includes(name)
const review = "[data-testid=review]"
if (want("swap")) await during("swap", /^Swap$/, review, swap, "#swap-modal")
if (want("popup")) await during("popup", /^Swap$/, review, popup, "#swap-modal")
if (want("panel"))
  await during(
    "panel",
    /^Buy$/,
    `#tao-swap-confirm-modal ${review}`,
    panel,
    "#tao-swap-confirm-modal"
  )
if (want("send"))
  await during("send", /^(Confirm|Send|Approve)$/, "[data-testid=review-details]", send)
if (want("stake"))
  await during("stake", /^Stake$/, "[data-testid=review-details]", stake, "#StakingModalDialog")
if (want("nominate"))
  await during(
    "nominate",
    /^Stake$/,
    "[data-testid=review-details]",
    nominate,
    "#StakingModalDialog"
  )
// The launch runtime takes one registration per 28,800 blocks: until then Review has to be off.
const nextAllowed = async () => {
  const api = "SubnetRegistrationRuntimeApi"
  const rt = await client.runtime()
  if (!(rt.runtimeApiMap() as any)[api]?.get_next_network_registration_block) return 0
  return Number(await client.runtimeApi(api, "get_next_network_registration_block"))
}
const bestBlock = async () =>
  Number((await client.call<{ number: string }>("chain_getHeader")).number)
if (want("register") && (await nextAllowed()) > (await bestBlock()) + 1) {
  const page = await open("dashboard.html#/bittensor/subnets")
  await openRegisterSubnet(page, url)
  await page.getByText("Next one allowed").waitFor()
  check(
    "register: too early, so it can't be reviewed",
    await page.getByRole("button", { name: "Review", exact: true }).isDisabled()
  )
  console.log(`GAP  register: its review can be tested from block ${await nextAllowed()}`)
  await page.close()
} else if (want("register"))
  await during("register", /^Register$/, "[data-testid=review-details]", register)
if (want("send-sent")) await after("send-sent", /^Send$/, send, "tx-progress", /^Success$/)
if (want("swap-sent")) await after("swap-sent", /^Swap$/, swap, undefined, undefined, "#swap-modal")
if (want("popup-sent"))
  await after("popup-sent", /^Swap$/, popup, undefined, undefined, "#swap-modal")
if (want("panel-sent"))
  await after("panel-sent", /^Buy$/, async () => {
    const page = await panel()
    await page.locator(`#tao-swap-confirm-modal ${review}`).waitFor()
    return page
  })

try {
  for (const o of await offersOf(client, own)) await devSend(account.kp, cancelOffer(o.id))
  await giveBack(check, account)
} catch (e) {
  check("give everything back", false, (e as Error).message)
}
const failed = await finish()
client.close()
console.log(failed ? `\n${failed} FAILED` : "\nevery review survives a network change")
process.exit(failed ? 1 : 0)
