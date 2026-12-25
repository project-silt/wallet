// "Show exact values" in two live reviews (W7, 4.3.2): the call is composed here first, the button
// is pressed, the review is signed, and the block must hold that very call. One transfer from the
// Send screen, one order from a site at 1/3 SILT, a price that never ends. Then a buy and a sell
// that fill, from the site.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=private-dir [SHOTS=dir] node exact43.ts
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { giveBack, makeAccount, sendOrStop } from "./account42.ts"
import { client, funder } from "./devtx.ts"
import {
  bond,
  cancelOffer,
  chill,
  nominate,
  placeOffer,
  stakeAlpha,
  transferSilt,
  unbond,
} from "./lib/calls.ts"
import { alphaPositions, offersOf, orderBook, siltBalance } from "./lib/reads.ts"
import { stakingAccount, stakingChain, validators } from "./lib/staking.ts"
import { prepareTx, type SiltCall } from "./lib/tx.ts"
import { parseAmount } from "./lib/units.ts"
import { openWallet } from "./wallet.ts"

const wallet = await openWallet("exact43")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const account = await makeAccount(wallet, "Savings")
const { own, kp } = account
const flat = (s: string) => s.replace(/\n+/g, " | ")

/** The calls this account signed in the newest blocks, as they stand there. */
const onChain = async (callHex: string) => {
  let at = await client.call<string>("chain_getBlockHash", [])
  for (let i = 0; i < 40; i++) {
    const { block } = await client.call<any>("chain_getBlock", [at])
    if (block.extrinsics.some((x: string) => x.endsWith(callHex.slice(2))))
      return Number(block.header.number)
    at = block.header.parentHash
  }
}

const signExact = async (
  page: Page,
  name: string,
  call: SiltCall,
  confirm: string,
  short: RegExp,
  full: RegExp
) => {
  const { callHex, nonce } = await prepareTx(client, own, call)
  const review = page.getByTestId("review-details")
  const rounded = flat(await review.innerText())
  check(`${name}: rounded first`, short.test(rounded) && !full.test(rounded), rounded)
  await shot(page, `${name}-1-rounded`)
  await page.getByRole("button", { name: "Show exact values" }).click()
  await page.waitForTimeout(500)
  const exact = flat(await review.innerText())
  check(`${name}: every digit after the press`, full.test(exact), exact)
  check(`${name}: the button goes back`, await page.getByTestId("review-exact").isVisible())
  await shot(page, `${name}-2-exact`)
  check(`${name}: nothing is sent by the press`, (await client.nonce(own)) === nonce)
  // a site's request is approved only once its end was seen
  await page.mouse.move(200, 300)
  await page.mouse.wheel(0, 5000)
  await page.waitForTimeout(800)
  await page.getByRole("button", { name: confirm, exact: true }).click()
  for (let i = 0; i < 60 && (await client.nonce(own)) === nonce; i++)
    await page.waitForTimeout(1000)
  await page.waitForTimeout(4000)
  await shot(page, `${name}-3-sent`)
  const block = await onChain(callHex)
  check(`${name}: signed once`, (await client.nonce(own)) === nonce + 1)
  check(`${name}: the block holds the call composed before`, !!block, `block ${block}, ${callHex}`)
}

try {
  await sendOrStop(
    check,
    "fund it",
    funder,
    transferSilt(own, parseAmount(process.env.STAKE ? "2.5" : "0.8"))
  )
  await account.tab.waitForTimeout(8000)

  const page = await ctx.newPage()
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto(url(`popup.html#/send?from=${own}`))
  await page.getByTestId("token-picker-row").first().click()
  await page.getByPlaceholder("Enter address").fill(funder.ss58Address)
  await page.waitForTimeout(1500)
  await page.keyboard.press("Enter")
  await page.locator("input").first().fill("0.123456789")
  await page.locator("[data-testid=component-review-button]:not([disabled])").click()
  await page.getByTestId("review-details").waitFor()
  await page.locator("[data-testid=confirm-and-sign]:not([disabled])").waitFor()
  await signExact(
    page,
    "send",
    transferSilt(funder.ss58Address, 123_456_789n),
    "Send",
    /≈ 0\.1235 SILT/,
    /0\.123456789 SILT/
  )

  const origin = "https://testnet.siltapp.io"
  await ctx.route(`${origin}/wallet-rehearsal-page`, (r) =>
    r.fulfill({ contentType: "text/html", body: "<!doctype html><title>site</title>" })
  )
  const site = await ctx.newPage()
  await site.goto(`${origin}/wallet-rehearsal-page`)
  const next = () => ctx.waitForEvent("page", { timeout: 20_000 })
  const coming = next()
  await site.evaluate(
    'void (window.enabling = window.injectedWeb3["silt-wallet"].enable("Rehearsal").then((i) => { window.injected = i }))'
  )
  let win = await coming
  await win.getByText("Savings", { exact: true }).click()
  await win.getByRole("button", { name: /^Connect( \d+)?$/ }).click()
  await site.evaluate("window.enabling")
  const genesisHash = await client.genesisHash()
  type Order = Parameters<typeof placeOffer>[0]
  /** The site asks for an order; the approval window, once its review is there. */
  const ask = async (o: Order) =>
    askFor({
      pallet: "OrderBook",
      method: "place_offer",
      args: {
        netuid: o.netuid,
        side: o.side,
        amount: String(o.amount),
        price: o.price,
        stake_to: null,
        from_hotkey: null,
        on_limit: o.rest ? "Rest" : "Cancel",
      },
    })
  const askFor = async (call: object) => {
    const coming = next()
    await site.evaluate(
      `void window.injected.silt.submit(${JSON.stringify({ address: own, genesisHash, call })}, () => {}).catch(() => {})`
    )
    const w = await coming
    await w.setViewportSize({ width: 400, height: 630 })
    await w.getByTestId("review-details").waitFor()
    await w.waitForTimeout(4000)
    return w
  }
  const order: Order = {
    netuid: 2,
    side: "Buy",
    amount: 123_456_789n,
    price: { n: 1, d: 3 },
    rest: true,
  }
  win = await ask(order)
  await signExact(
    win,
    "site-order",
    placeOffer(order),
    "Approve",
    /\b0\.3334 SILT or better/,
    /≈ 0\.333333333334 SILT or better/
  )
  await win.close() // the next request waits until this result is closed

  // a buy and a sell that fill, asked for by the site: 2% past the best offer of the other side
  for (const side of ["Buy", "Sell"] as const) {
    const held = async () => {
      const p = (await alphaPositions(client, own)).find((x) => x.netuid === 2)
      const staked = p?.staked.reduce((sum, x) => sum + x.amount, 0n) ?? 0n
      return { alpha: (p?.free ?? 0n) + staked, silt: (await siltBalance(client, own)).free }
    }
    const was = await held()
    const book = await orderBook(client, 2)
    const best = side === "Buy" ? book.asks[0].price : book.bids[0].price
    const past = side === "Buy" ? 1.02 : 0.98
    const o: Order = {
      netuid: 2,
      side,
      amount: side === "Buy" ? 150_000_000n : 30_000_000n,
      price: { n: Math.round((Number(best.n) / Number(best.d)) * past * 10_000), d: 10_000 },
      rest: false,
    }
    const { callHex, nonce } = await prepareTx(client, own, placeOffer(o))
    const w = await ask(o)
    const name = `site-${side.toLowerCase()}`
    console.log(`     ${name}: ${flat(await w.getByTestId("review-details").innerText())}`)
    await shot(w, `${name}-1-review`)
    await w.mouse.move(200, 300)
    await w.mouse.wheel(0, 5000)
    await w.waitForTimeout(800)
    await w.getByRole("button", { name: "Approve", exact: true }).click()
    for (let i = 0; i < 60 && (await client.nonce(own)) === nonce; i++) await w.waitForTimeout(1000)
    await w.waitForTimeout(4000)
    await shot(w, `${name}-2-sent`)
    const block = await onChain(callHex)
    check(
      `${name}: the block holds the call composed before`,
      !!block,
      `block ${block}, ${callHex}`
    )
    const is = await held()
    await w.close()
    console.log(`     ${name}: ${was.silt} → ${is.silt} grains, ${was.alpha} → ${is.alpha} alpha`)
    check(
      `${name}: it traded`,
      side === "Buy"
        ? is.alpha > was.alpha && is.silt < was.silt
        : is.alpha === was.alpha - o.amount && is.silt > was.silt
    )
  }

  // STAKE=1: one stake of subnet tokens and one nomination, asked for by the site
  if (process.env.STAKE) {
    const hotkey = "5DtYEoUv3WNY9hMgoZJRhYecXynrhznJZaxp4qhGgkPSPsKZ" // SN2's validator
    win = await askFor({
      pallet: "SubtensorModule",
      method: "stake_alpha",
      args: { hotkey, netuid: 2, amount: "12345678" },
    })
    await signExact(
      win,
      "site-alpha-stake",
      stakeAlpha(hotkey, 2, 12_345_678n),
      "Approve",
      /5DtYE…SPsKZ/,
      new RegExp(`0\\.012345678 [^]*${hotkey}`)
    )
    await win.close()
    const positions = await alphaPositions(client, own)
    const at = positions.find((p) => p.netuid === 2)?.staked.find((s) => s.hotkey === hotkey)
    check("site-alpha-stake: it is staked there", (at?.amount ?? 0n) > 12_300_000n, `${at?.amount}`)

    const chain = await stakingChain(client)
    await sendOrStop(check, "bond", kp, bond(chain.minNominatorBond + 100_000_000n, "Staked"))
    const { stash } = (await validators(client, chain.activeEra))[0]
    win = await askFor({ pallet: "Staking", method: "nominate", args: { targets: [stash] } })
    await signExact(
      win,
      "site-nominate",
      nominate([stash]),
      "Approve",
      /Silt Testnet/,
      new RegExp(stash)
    )
    await win.close()
    const now = await stakingAccount(client, own, chain.activeEra)
    check("site-nominate: the chain has it", String(now?.targets) === stash, String(now?.targets))
  }
} catch (e) {
  check("it ran to the end", false, String(e))
  for (const [i, p] of ctx.pages().entries()) await shot(p, `stopped-${i}`).catch(() => {})
} finally {
  for (const o of await offersOf(client, own))
    await sendOrStop(check, "cancel the order", kp, cancelOffer(o.id))
  if (process.env.STAKE) {
    const s = await stakingAccount(client, own, (await stakingChain(client)).activeEra)
    if (s?.targets) await sendOrStop(check, "stop staking", kp, chill())
    if (s?.active) await sendOrStop(check, "unstake", kp, unbond(s.active))
  }
  await giveBack(check, account)
}
const failed = await finish()
client.close()
console.log(failed ? `\n${failed} FAILED` : "\nboth calls on chain are the ones composed before")
process.exit(failed ? 1 : 0)
