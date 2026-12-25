// A throwaway account in the 4.2 extension, with SILT and alpha from the test funder, for the
// rehearsals that sign. The script makes the phrase itself, so that it can give everything back:
// it is kept in KEEP (a private folder) until giveBack() has done so, and is never printed.
import { rmSync, writeFileSync } from "node:fs"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { CryptoType, client, devSend, funder, Keypair } from "./devtx.ts"
import { placeOffer, transferAlpha, transferSilt, unstakeAlpha } from "./lib/calls.ts"
import { estimate } from "./lib/estimate.ts"
import { alphaPositions, orderBook, siltBalance } from "./lib/reads.ts"
import { prepareTx, type SiltCall } from "./lib/tx.ts"
import { formatAmount, parseAmount } from "./lib/units.ts"
import { type openWallet, startImport } from "./wallet.ts"

export type Wallet = Awaited<ReturnType<typeof openWallet>>

/** Through Talisman's onboarding and its import screen. */
export async function makeAccount(
  { ctx, url, check }: Wallet,
  name: string,
  words: string = Keypair.generateMnemonic(24)
) {
  const keep = process.env.KEEP
  if (!keep) throw new Error("Set KEEP to a private folder for the throwaway phrase")
  const kp = Keypair.fromMnemonic(words, CryptoType.MlDsa65Fixed)
  const own: string = kp.ss58Address
  const file = `${keep}/throwaway-${own}.phrase`
  writeFileSync(file, words, { mode: 0o600 })

  const first = await ctx.newPage()
  await first.setViewportSize({ width: 1280, height: 800 })
  await startImport(first, url)
  const tab: Page = await ctx.newPage()
  await tab.setViewportSize({ width: 1440, height: 900 })
  await tab.goto(url("dashboard.html#/accounts/add/mnemonic"))
  await tab.getByPlaceholder("Choose a name").fill(name)
  await tab.getByPlaceholder("Enter your 24 recovery words").fill(words)
  await tab.getByTestId("phrase-account").waitFor()
  await tab.getByTestId("account-add-mnemonic-import-button").click()
  await tab.waitForTimeout(4000)
  const stored: string = await tab.evaluate(async () =>
    JSON.stringify(await (globalThis as any).chrome.storage.local.get(null))
  )
  check("a throwaway account", stored.includes(own), own)
  if (!stored.includes(own)) process.exit(1)
  return { own, kp, file, tab }
}

export type Throwaway = Awaited<ReturnType<typeof makeAccount>>

/**
 * The funder is shared. Another copy may take its nonce first: the node then turns this one down
 * (1010 stale, 1014 priority too low), so nothing was sent and it can be tried again.
 */
const sendOnce = async (kp: any, call: SiltCall) => {
  for (let tries = 0; ; tries++)
    try {
      return await devSend(kp, call)
    } catch (e) {
      if (kp !== funder || tries > 8 || ![1010, 1014].includes((e as { code?: number }).code ?? 0))
        throw e
      await new Promise((done) => setTimeout(done, 9_000))
    }
}

export const sendOrStop = async (check: Wallet["check"], what: string, kp: any, call: SiltCall) => {
  const r = await sendOnce(kp, call)
  check(what, r.ok, r.ok ? r.hash : r.error)
  if (!r.ok) throw new Error(`${what}: ${r.error}`)
}

/** SILT, and alpha the funder buys on the order book, through the script's own chain client. */
export async function fund(check: Wallet["check"], own: string, market: number) {
  const before = (await siltBalance(client, funder.ss58Address)).free
  console.log(`     the funder holds ${formatAmount(before, 9)} SILT`)
  await sendOrStop(
    check,
    "fund it",
    funder,
    transferSilt(own, parseAmount(process.env.FUND ?? "0.1"))
  )
  const freeAlpha = async () =>
    (await alphaPositions(client, funder.ss58Address)).find((p) => p.netuid === market)?.free ?? 0n
  const had = await freeAlpha()
  let bought = 0n
  // The price can move before the block, and then little or nothing is bought: go on until it is most.
  for (let i = 0, wanted = 0n; i < 6 && (!wanted || bought * 10n < wanted * 8n); i++) {
    const quote = estimate(
      await orderBook(client, market),
      "Buy",
      parseAmount(process.env.BUY ?? "0.1")
    )
    if (!quote) throw new Error(`SN${market} has no offers to buy from`)
    wanted ||= quote.gets
    await sendOrStop(
      check,
      "the funder buys alpha",
      funder,
      placeOffer({
        netuid: market,
        side: "Buy",
        amount: quote.used,
        price: quote.limit,
        rest: false,
      })
    )
    bought = (await freeAlpha()) - had
  }
  await sendOrStop(check, "and gives it to the account", funder, transferAlpha(own, market, bought))
  return bought
}

/** Unstakes everything and sends all alpha and SILT back to the funder. */
export async function giveBack(
  check: Wallet["check"],
  { own, kp, file }: Pick<Throwaway, "own" | "kp" | "file">,
  /** for an account that still owns something, such as a subnet */
  keepPhrase = false
) {
  for (const p of await alphaPositions(client, own))
    for (const s of p.staked)
      await sendOrStop(
        check,
        `give back: unstake SN${p.netuid}`,
        kp,
        unstakeAlpha(s.hotkey, p.netuid, s.amount)
      )
  for (const p of await alphaPositions(client, own))
    if (p.free > 0n)
      await sendOrStop(
        check,
        `give back: SN${p.netuid} alpha`,
        kp,
        transferAlpha(funder.ss58Address, p.netuid, p.free)
      )
  const { free } = await siltBalance(client, own)
  // less than a few fees isn't worth sending
  if (free > 5_000_000n) {
    const { fee } = await prepareTx(client, own, transferSilt(funder.ss58Address, free))
    await sendOrStop(
      check,
      "give back: SILT",
      kp,
      transferSilt(funder.ss58Address, free - fee - fee / 10n)
    )
  }
  const left = (await siltBalance(client, own)).free
  const alpha = (await alphaPositions(client, own)).length
  check("nothing is left behind but change", left <= 5_000_000n && !alpha, formatAmount(left, 9))
  const back = (await siltBalance(client, funder.ss58Address)).free
  console.log(`     the funder holds ${formatAmount(back, 9)} SILT`)
  if (!keepPhrase) rmSync(file)
}

/**
 * Waits until the newest block is final. The wallet reads a stake there for its review, so one of
 * the last blocks is called "no stake" until then (W7, VN-6).
 */
export async function untilFinal() {
  const height = async (hash: string) =>
    Number((await client.call<{ number: string }>("chain_getHeader", [hash])).number)
  const best = await height(await client.call<string>("chain_getBlockHash", []))
  for (let i = 0; i < 90; i++) {
    if ((await height(await client.call<string>("chain_getFinalizedHead", []))) >= best) return
    await new Promise((done) => setTimeout(done, 2_000))
  }
  throw new Error(`Block ${best} isn't final after 3 minutes`)
}
