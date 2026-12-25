// "You have no stake there" must not stand in a review of a stake the account has (W7, VN-6).
// The wallet reads the stake at the finalized block, so a stake of the last blocks isn't in it yet.
// Opens the reviews of a sale from stake and of unstaking, declines each, and prints what they say
// with the best and the finalized block.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=dir OLD_STAKE=phrase-file
//   [FRESH=clean] node held43.ts       FRESH=clean: a build where the new stake is seen at once
import { readFileSync, writeFileSync } from "node:fs"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { fund, giveBack, sendOrStop } from "./account42.ts"
import { CryptoType, client, Keypair } from "./devtx.ts"
import { stakeAlpha } from "./lib/calls.ts"
import { fromHex, toHex } from "./lib/client.ts"
import { alphaPositions, lastPrice } from "./lib/reads.ts"
import { parseAmount } from "./lib/units.ts"
import { openWallet, startImport } from "./wallet.ts"

const HOTKEY = "5DtYEoUv3WNY9hMgoZJRhYecXynrhznJZaxp4qhGgkPSPsKZ"
const { OLD_STAKE, FRESH, KEEP } = process.env
if (!OLD_STAKE || !KEEP) throw new Error("Set OLD_STAKE and KEEP")
const wallet = await openWallet("held43")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const WARNING = /no stake there/

const height = async (hash: string) =>
  Number((await client.call<{ number: string }>("chain_getHeader", [hash])).number)
const blocks = async () => {
  const [best, final] = await Promise.all([
    client.call<string>("chain_getBlockHash", []),
    client.call<string>("chain_getFinalizedHead", []),
  ])
  return { best: await height(best), final: await height(final) }
}
const staked = async (own: string) =>
  (await alphaPositions(client, own))
    .find((p) => p.netuid === 2)
    ?.staked.find((s) => s.hotkey === HOTKEY)?.amount ?? 0n

const add = async (name: string, words: string) => {
  const own: string = Keypair.fromMnemonic(words, CryptoType.MlDsa65Fixed).ss58Address
  const tab = await ctx.newPage()
  await tab.setViewportSize({ width: 1280, height: 800 })
  await tab.goto(url("dashboard.html#/accounts/add/mnemonic"))
  await tab.getByPlaceholder("Choose a name").fill(name)
  await tab.getByPlaceholder("Enter your 24 recovery words").fill(words)
  await tab.getByTestId("phrase-account").waitFor()
  await tab.getByTestId("account-add-mnemonic-import-button").click()
  await tab.waitForTimeout(5000)
  await tab.close()
  return own
}

const origin = "https://testnet.siltapp.io"
let site: Page
const next = () => ctx.waitForEvent("page", { timeout: 20_000 })
const connect = async (names: string[]) => {
  await ctx.route(`${origin}/wallet-rehearsal-page`, (r) =>
    r.fulfill({ contentType: "text/html", body: "<!doctype html><title>site</title>" })
  )
  site = await ctx.newPage()
  await site.goto(`${origin}/wallet-rehearsal-page`)
  const coming = next()
  await site.evaluate(
    'void (window.enabling = window.injectedWeb3["silt-wallet"].enable("Rehearsal").then((i) => { window.injected = i }))'
  )
  const win = await coming
  for (const n of names) await win.getByText(n, { exact: true }).click()
  await win.getByRole("button", { name: /^Connect( \d+)?$/ }).click()
  await site.evaluate("window.enabling")
}

/** Prints the review and checks it; `warned` is what is expected of it. */
let stakedBy = 0 // the block that has the new stake, while it must not be final
const read = async (page: Page, id: string, name: string, warned: boolean) => {
  const review = page.getByTestId(id).last()
  await review.waitFor()
  // it shows a spinner until the chain has answered, which a slow testnet takes longer than 2.5 s for
  for (let i = 0; i < 30 && !(await review.innerText()).trim(); i++) await page.waitForTimeout(1000)
  await page.waitForTimeout(1000)
  const said = (await review.innerText()).replace(/\n+/g, " | ")
  const { best, final } = await blocks()
  console.log(`     ${name}: best ${best}, finalized ${final}: ${said}`)
  // looked up after the review was read, so it wasn't final at that moment either
  if (stakedBy)
    check(`${name}: the stake isn't final yet`, final < stakedBy, `${final} < ${stakedBy}`)
  await shot(page, `held-${name}`)
  check(
    `${name}: ${warned ? "the warning is there" : "the validator, and no warning"}`,
    warned ? WARNING.test(said) : !WARNING.test(said) && /5DtYE…SPsKZ/.test(said),
    `best ${best}, finalized ${final}`
  )
}
const genesisHash = await client.genesisHash()
const bySite = async (own: string, call: object, name: string, warned: boolean) => {
  const coming = next()
  const request = JSON.stringify({ address: own, genesisHash, call })
  await site.evaluate(`void window.injected.silt.submit(${request}, () => {}).catch(() => {})`)
  const win = await coming
  await win.setViewportSize({ width: 400, height: 630 })
  await read(win, "review-details", name, warned)
  await win.getByRole("button", { name: "Cancel", exact: true }).click()
  await site.waitForTimeout(1500)
  if (!win.isClosed()) await win.close()
}
const last = (await lastPrice(client, 2)) as { n: number; d: number }
const siteSale = {
  pallet: "OrderBook",
  method: "place_offer",
  args: {
    netuid: 2,
    side: "Sell",
    amount: "10000000",
    price: { n: Math.round((last.n / last.d) * 20_000), d: 10_000 },
    stake_to: null,
    from_hotkey: HOTKEY,
    on_limit: "Rest",
  },
}
const siteUnstake = {
  pallet: "SubtensorModule",
  method: "unstake_alpha",
  args: { hotkey: HOTKEY, netuid: 2, amount: "10000000" },
}
const open = async (path: string) => {
  const page = await ctx.newPage()
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(url(path))
  await page.waitForTimeout(7000)
  return page
}
/** The wallet's own screens, for the account that is shown alone. */
const sale = async (own: string, name: string) => {
  const page = await open(`dashboard.html#/portfolio/tokens?account=${own}`)
  await page.getByRole("button", { name: "Swap", exact: true }).first().click()
  const modal = page.locator("#swap-modal")
  for (const [i, token] of ["ORCA", "SILT"].entries()) {
    await modal.locator("button[aria-haspopup=dialog]").nth(i).click()
    const rows = page.locator("#swap-modal-token-picker").getByTestId("token-picker-row")
    await rows.first().waitFor()
    await page.waitForTimeout(500)
    await rows.getByText(token, { exact: true }).first().click()
    await page.waitForTimeout(800)
  }
  await modal.getByRole("button", { name: /^Unstaked / }).click()
  await modal.getByRole("option").nth(1).click()
  await modal.locator("#swap-amount-input").fill("0.01")
  await page.waitForTimeout(3500)
  await modal.getByRole("button", { name: "Review", exact: true }).click()
  await read(page, "review", name, false)
  await page.close()
}
const unstake = async (name: string) => {
  const page = await open("dashboard.html#/bittensor/subnets/2")
  await page.getByRole("button", { name: "Unstake", exact: true }).last().click()
  await page.locator("input[inputmode=decimal]").last().fill("0.01")
  await page.waitForTimeout(2000)
  await page
    .getByRole("button", { name: /^review$/i })
    .last()
    .click()
  await read(page, "review-details", name, false)
  await page.close()
}

const first = await ctx.newPage()
await first.setViewportSize({ width: 1280, height: 800 })
await startImport(first, url)
const words: string = Keypair.generateMnemonic(24)
let fresh = ""
try {
  // ---- a stake from long ago ----
  const old = await add("Old stake", readFileSync(OLD_STAKE, "utf8").trim())
  const at = (await blocks()).best - 100
  const then = await client.call<string>("chain_getBlockHash", [at])
  const rt = await client.runtime()
  const spec = (rt.runtimeApiMap() as any).StakeInfoRuntimeApi.get_stake_info_for_coldkey
  const raw = await client.call<string>("state_call", [
    "StakeInfoRuntimeApi_get_stake_info_for_coldkey",
    toHex(rt.encode(spec.inputs[0][1], old)),
    then,
  ])
  const row = (
    rt.decode(spec.output, fromHex(raw)) as { hotkey: string; netuid: number; stake: unknown }[]
  ).find((s) => s.hotkey === HOTKEY && Number(s.netuid) === 2)
  check("the stake is older than 100 blocks", !!row, `${row?.stake} at block ${at}`)
  await sale(old, "old-sale")
  await unstake("old-unstake")
  // ---- and the account for a stake of this minute, made now so that the site knows both ----
  const kp = Keypair.fromMnemonic(words, CryptoType.MlDsa65Fixed)
  fresh = kp.ss58Address
  const file = `${KEEP}/throwaway-${fresh}.phrase`
  writeFileSync(file, words, { mode: 0o600 })
  await add("New stake", words)
  await connect(["Old stake", "New stake"])
  await bySite(old, siteSale, "old-site-sale", false)
  await bySite(old, siteUnstake, "old-site-unstake", false)

  // ---- a stake of this minute ----
  process.env.FUND = "0.2"
  process.env.BUY = "0.2"
  await fund(check, fresh, 2)
  await sendOrStop(check, "stake 0.05 ORCA", kp, stakeAlpha(HOTKEY, 2, parseAmount("0.05")))
  // the first block that has it, not only the newest one
  let { best: block } = await blocks()
  const has = async (n: number) => {
    const raw = await client.call<string>("state_call", [
      "StakeInfoRuntimeApi_get_stake_info_for_coldkey",
      toHex(rt.encode(spec.inputs[0][1], fresh)),
      await client.call<string>("chain_getBlockHash", [n]),
    ])
    return (rt.decode(spec.output, fromHex(raw)) as { hotkey: string }[]).some(
      (s) => s.hotkey === HOTKEY
    )
  }
  while (await has(block - 1)) block--
  stakedBy = block
  check("the chain has the stake", (await staked(fresh)) > 0n, `first in block ${block}`)
  const warned = FRESH !== "clean"
  await bySite(fresh, siteSale, "new-site-sale", warned)
  await bySite(fresh, siteUnstake, "new-site-unstake", warned)
  stakedBy = 0
  while ((await blocks()).final <= block) await site.waitForTimeout(2000)
  await bySite(fresh, siteSale, "final-site-sale", false)
  await bySite(fresh, siteUnstake, "final-site-unstake", false)
  await giveBack(check, { own: fresh, kp, file } as never)
} catch (e) {
  check("it ran to the end", false, String(e))
  for (const [i, p] of ctx.pages().entries()) await shot(p, `stopped-${i}`).catch(() => {})
}
const failed = await finish()
client.close()
process.exit(failed ? 1 : 0)
