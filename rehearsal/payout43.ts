// Staking rewards, paid out by a site's request (W7, before 4.3.3 is published): an account that
// nominated through a whole finished reward round signs the payout in the wallet. The call is
// composed here first, and the block must hold that very call. The reward is read from the chain.
//
//   CHROMIUM=… EP=wss://… STAKER=phrase-file ERA=n [DRY=1] [SHOTS=dir] node payout43.ts
//
// DRY=1 stops at the review and declines it.
import { readFileSync } from "node:fs"
import { CryptoType, client, Keypair } from "./devtx.ts"
import { payoutStakers } from "./lib/calls.ts"
import { siltBalance } from "./lib/reads.ts"
import { eraRewards, stakingAccount, stakingChain } from "./lib/staking.ts"
import { prepareTx } from "./lib/tx.ts"
import { formatAmount } from "./lib/units.ts"
import { openWallet, startImport } from "./wallet.ts"

const { STAKER, ERA, DRY } = process.env
if (!STAKER || !ERA) throw new Error("Set STAKER and ERA")
const words = readFileSync(STAKER, "utf8").trim()
const own: string = Keypair.fromMnemonic(words, CryptoType.MlDsa65Fixed).ss58Address
const era = Number(ERA)
const { activeEra } = await stakingChain(client)
console.log(`     ${own}, round ${era}; the chain is in round ${activeEra}`)
if (era >= activeEra) {
  console.log("GAP  that reward round hasn't ended yet")
  process.exit(2)
}
const targets = (await stakingAccount(client, own, activeEra))?.targets ?? []
const reward = async () =>
  (await eraRewards(client, own, targets, activeEra)).find((r) => r.era === era)

const wallet = await openWallet("payout43")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
try {
  const due = await reward()
  const validator = due?.validator ?? targets[0]
  const page0 = due?.page ?? 0
  console.log(`     due: ${due ? formatAmount(due.amount, 9) : "nothing"}, through ${validator}`)
  if (!DRY) check("a reward is due and not paid yet", !!due && !due.claimed)

  const first = await ctx.newPage()
  await first.setViewportSize({ width: 1280, height: 800 })
  await startImport(first, url)
  const tab = await ctx.newPage()
  await tab.setViewportSize({ width: 1280, height: 800 })
  await tab.goto(url("dashboard.html#/accounts/add/mnemonic"))
  await tab.getByPlaceholder("Choose a name").fill("Staker")
  await tab.getByPlaceholder("Enter your 24 recovery words").fill(words)
  await tab.getByTestId("account-add-mnemonic-import-button").click()
  await tab.waitForTimeout(6000)
  check(
    "the staker is in the wallet",
    JSON.stringify(
      await tab.evaluate(async () => (globalThis as any).chrome.storage.local.get(null))
    ).includes(own)
  )

  const origin = "https://testnet.siltapp.io"
  await ctx.route(`${origin}/wallet-rehearsal-page`, (r) =>
    r.fulfill({ contentType: "text/html", body: "<!doctype html><title>site</title>" })
  )
  const site = await ctx.newPage()
  await site.goto(`${origin}/wallet-rehearsal-page`)
  const next = () => ctx.waitForEvent("page", { timeout: 20_000 })
  let coming = next()
  await site.evaluate(
    'void (window.enabling = window.injectedWeb3["silt-wallet"].enable("Rehearsal").then((i) => { window.injected = i }))'
  )
  let win = await coming
  await win.getByText("Staker", { exact: true }).click()
  await win.getByRole("button", { name: /^Connect( \d+)?$/ }).click()
  await site.evaluate("window.enabling")

  const call = payoutStakers(validator, era, page0)
  const { callHex, nonce } = await prepareTx(client, own, call)
  const before = (await siltBalance(client, own)).free
  const genesisHash = await client.genesisHash()
  coming = next()
  const request = {
    address: own,
    genesisHash,
    call: { pallet: call.pallet, method: call.name, args: call.params },
  }
  await site.evaluate(
    `void window.injected.silt.submit(${JSON.stringify(request)}, (x) => { window.answer = JSON.stringify(x) }).catch((e) => { window.refused = String(e?.code ?? '') + ' ' + String(e?.message ?? e) })`
  )
  win = await coming.catch(async (e) => {
    console.log(
      `     the wallet answered: ${await site.evaluate("window.refused ?? window.answer")}`
    )
    throw e
  })
  await win.setViewportSize({ width: 400, height: 630 })
  const review = win.getByTestId("review-details")
  await review.waitFor()
  await win.waitForTimeout(4000)
  const said = (await review.innerText()).replace(/\n+/g, " | ")
  console.log(`     ${said}`)
  check("the review says it pays out staking rewards", /Pay out/i.test(said))
  check("and for which round", new RegExp(`\\b${era}\\b`).test(said))
  await shot(win, "payout-1-review")
  await win.getByRole("button", { name: "Show exact values" }).click()
  await win.waitForTimeout(500)
  check("the validator's full address is there", (await review.innerText()).includes(validator))
  await shot(win, "payout-2-exact")
  await win.mouse.move(200, 300)
  await win.mouse.wheel(0, 5000)
  await win.waitForTimeout(800)
  if (DRY) {
    await win.getByRole("button", { name: "Cancel", exact: true }).click()
    await site.waitForTimeout(3000)
    check("declined, and nothing was sent", (await client.nonce(own)) === nonce)
  } else {
    await win.getByRole("button", { name: "Approve", exact: true }).click()
    for (let i = 0; i < 60 && (await client.nonce(own)) === nonce; i++)
      await win.waitForTimeout(1000)
    await win.waitForTimeout(6000)
    await shot(win, "payout-3-sent")
    check("signed once", (await client.nonce(own)) === nonce + 1)
    let at = await client.call<string>("chain_getBlockHash", [])
    let found: number | undefined
    for (let i = 0; i < 40 && found === undefined; i++) {
      const { block } = await client.call<any>("chain_getBlock", [at])
      if (block.extrinsics.some((x: string) => x.endsWith(callHex.slice(2))))
        found = Number(block.header.number)
      at = block.header.parentHash
    }
    check("the block holds the call composed before", found !== undefined, `${found}, ${callHex}`)
    const got = (await siltBalance(client, own)).free - before
    console.log(`     free balance: +${formatAmount(got, 9)} SILT, the fee taken off`)
    check(
      "the reward arrived, less the fee",
      !!due && got <= due.amount + 1n && got > due.amount - 10_000_000n
    )
    check("the chain has it as paid", (await reward())?.claimed === true)
  }
} catch (e) {
  check("it ran to the end", false, String(e))
  for (const [i, p] of ctx.pages().entries()) await shot(p, `stopped-${i}`).catch(() => {})
}
const failed = await finish()
client.close()
process.exit(failed ? 1 : 0)
