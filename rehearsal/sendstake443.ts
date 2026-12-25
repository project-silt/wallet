// 4.4.3: Send moves staked subnet tokens with transfer_stake (Lee, Dec 18). On the testnet, a
// throwaway account gets 0.1 SN8 staked behind a validator, then sends 0.04 of it, staked, to a new
// address through the wallet's own screens: the "Send from" choice, the unseen-address stop screen,
// the review line "Send 0.04 SN8, staked behind X, to 5…", and the chain afterwards (the stake moved
// to the receiver behind the same validator, exactly). Everything goes back to the funder.
//
//   CHROMIUM=… EP=wss://testnet-rpc.siltnetwork.org FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=dir
//     EXT=dir [SHOTS=dir] node sendstake443.ts
import { randomBytes } from "node:crypto"
import { giveBack, makeAccount, sendOrStop } from "./account42.ts"
import { CryptoType, client, funder, Keypair } from "./devtx.ts"
import { stakeAlpha, transferAlpha, transferSilt } from "./lib/calls.ts"
import { alphaPositions, subnetHotkeys } from "./lib/reads.ts"
import { openWallet } from "./wallet.ts"

const NETUID = Number(process.env.NETUID ?? 8)
const STAKE = 100_000_000n
const SEND = 40_000_000n
const wallet = await openWallet("sendstake443")
const { ctx, url, shot, check, finish } = wallet
const account = await makeAccount(wallet, "Staked sender")
const { own, kp } = account
const receiver = Keypair.fromSeed(new Uint8Array(randomBytes(32)), CryptoType.MlDsa65Fixed)
const to: string = receiver.ss58Address

const stakeOf = async (a: string, hotkey: string) =>
  (await alphaPositions(client, a))
    .find((p) => p.netuid === NETUID)
    ?.staked.find((s) => s.hotkey === hotkey)?.amount ?? 0n

let hotkey = ""
try {
  // ---- setup, through the script's own chain client ----
  ;[{ hotkey }] = await subnetHotkeys(client, NETUID)
  check(`a validator on SN${NETUID}`, !!hotkey, hotkey)
  await sendOrStop(check, "fund it with 0.3 SILT", funder, transferSilt(own, 300_000_000n))
  await sendOrStop(check, `give it 0.1 SN${NETUID}`, funder, transferAlpha(own, NETUID, STAKE))
  await sendOrStop(
    check,
    "it stakes the 0.1 behind the validator",
    kp,
    stakeAlpha(hotkey, NETUID, STAKE)
  )
  const staked0 = await stakeOf(own, hotkey)
  check("staked on chain", staked0 > 0n, String(staked0))

  // ---- the wallet: Send, from the stake ----
  const page = await ctx.newPage()
  await page.setViewportSize({ width: 400, height: 600 })
  await page.goto(url("popup.html?embedded#/portfolio"))
  await page.evaluate(
    (q) => {
      location.hash = `/send/to?${q}`
    },
    String(new URLSearchParams({ from: own, tokenId: `testnet:substrate-dtao:${NETUID}` }))
  )
  await page.getByPlaceholder("Enter address").fill(to)
  await page.waitForTimeout(1500)
  await page.keyboard.press("Enter")
  const from = page.getByTestId("send-from")
  check(
    '"Send from" is offered',
    await from.waitFor({ timeout: 60_000 }).then(
      () => true,
      () => false
    )
  )
  await shot(page, "1-send-from")
  // nothing unstaked here, so the stake is chosen already; choose it by name all the same
  const chosen = (await from.innerText()).replace(/\s+/g, " ")
  if (!/Staked behind/.test(chosen)) {
    await from.getByRole("button").first().click()
    await page.getByRole("option").filter({ hasText: "Staked behind" }).first().click()
  }
  check(
    "the stake is the one chosen",
    /Staked behind/.test((await from.innerText()).replace(/\s+/g, " ")),
    chosen
  )
  check(
    "it says the tokens stay staked",
    (await from.innerText()).includes("They stay staked with this validator.")
  )
  const amount = page.locator("input").first()
  for (let i = 0; i < 5 && (await amount.inputValue()) !== "0.04"; i++) {
    await amount.fill("0.04", { timeout: 30_000 })
    await page.waitForTimeout(800)
  }
  const review = page.locator("[data-testid=component-review-button]:not([disabled])")
  await review.waitFor({ timeout: 60_000 }).catch(async (e) => {
    await shot(page, "2-form-stuck")
    console.log(
      `     form: ${(await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 700)}`
    )
    throw e
  })
  await shot(page, "2-form")
  await review.click()
  const stop = page.getByTestId("unknown-recipient")
  if (
    await stop.waitFor({ timeout: 45_000 }).then(
      () => true,
      () => false
    )
  ) {
    check("an unseen address: the stop screen first", true)
    await stop.getByText(/I've checked this address/).click()
    await stop.getByRole("button", { name: "Continue" }).click()
  } else check("an unseen address: the stop screen first", false)
  await page.locator("[data-testid=confirm-and-sign]:not([disabled])").waitFor({ timeout: 60_000 })
  const body = (await page.locator("body").innerText()).replace(/\s+/g, " ")
  await shot(page, "3-review")
  const title = body.match(/Send 0\.04 \S+, staked behind .+?, to 5\S+/)?.[0]
  check('the review: "Send 0.04 SN…, staked behind …, to 5…"', !!title, title ?? body.slice(0, 300))
  await page.getByTestId("confirm-and-sign").click()
  const done = await page
    .locator("[data-testid=tx-progress][data-status=success]")
    .waitFor({ timeout: 120_000 })
    .then(
      () => true,
      () => false
    )
  await shot(page, "4-done")
  check("the wallet says Success", done)

  // ---- the chain ----
  let mine = await stakeOf(own, hotkey)
  let theirs = await stakeOf(to, hotkey)
  for (let i = 0; i < 20 && theirs === 0n; i++) {
    await new Promise((r) => setTimeout(r, 3000))
    mine = await stakeOf(own, hotkey)
    theirs = await stakeOf(to, hotkey)
  }
  console.log(`     sender staked ${staked0} → ${mine}, receiver staked 0 → ${theirs}`)
  // stake is kept as shares, and the chain rounds a grain down (staking 0.1 leaves 0.099999999)
  const near = (x: bigint) => x <= SEND && SEND - x <= 1n
  check("the receiver holds 0.04 staked behind the same validator, to a grain", near(theirs))
  // the same share rounding: the chain may keep one grain of the sender's 0.04 (4.5.0 RC 2 run)
  check(
    "the sender's stake fell by what the receiver got, to a grain",
    staked0 - mine - theirs >= 0n && staked0 - mine - theirs <= 1n,
    `${staked0 - mine} out, ${theirs} in`
  )
  const free = (await alphaPositions(client, to)).find((p) => p.netuid === NETUID)?.free ?? 0n
  check("nothing arrived unstaked", free === 0n)

  // ---- Activity ----
  const log = (await ctx
    .serviceWorkers()[0]
    .evaluate(
      async (a) =>
        ((await chrome.storage.local.get("siltActivity")).siltActivity as any)?.[a] ?? [],
      own
    )) as { title: string }[]
  console.log(`     Activity: ${log[0]?.title}`)
  check(
    "Activity names what was sent, the validator and the receiver",
    /^Send 0\.04 \S+, staked behind .+, to 5/.test(log[0]?.title ?? "")
  )
  await page.close()
} finally {
  // ---- everything back to the funder ----
  try {
    if (hotkey && (await stakeOf(to, hotkey)) > 0n) {
      await sendOrStop(check, "fees for the receiver", funder, transferSilt(to, 30_000_000n))
      await giveBack(check, { own: to, kp: receiver, file: "" }, true)
    }
  } catch (e) {
    check("give back the receiver's stake", false, String(e))
  }
  await giveBack(check, account)
}
process.exit((await finish()) ? 1 : 0)
