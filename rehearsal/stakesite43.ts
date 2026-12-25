// Siltapp's Stake page with the real wallet on the testnet: connect, a first stake in two
// approvals, the same validators after coming back, other validators, and everything unstaked.
// Each approval's call is printed with its transaction, and each result is read from the chain.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… KEEP=dir [EXT=dir] [SHOTS=dir] node stakesite43.ts
//
// With CODE_SHA256=… SPEC=… EP is a private chain whose genesis must carry that runtime. The wallet
// goes to it as a custom node. The page stays at its public address, the only place the wallet
// answers; in this browser alone its node is EP and its genesis hash that chain's. //Alice pays for
// more validators when there are too few to choose from. Only a node on 127.0.0.1 that isn't the
// public testnet will do; DRY_RUN=1 tries the same way on the testnet, which proves nothing about EP.
import { createHash } from "node:crypto"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { giveBack, makeAccount, sendOrStop } from "./account42.ts"
import { CryptoType, client, devSend, funder, Keypair } from "./devtx.ts"
import { bond, chill, transferSilt, unbond } from "./lib/calls.ts"
import { siltBalance } from "./lib/reads.ts"
import { stakingAccount, stakingChain, validators } from "./lib/staking.ts"
import { formatAmount, parseAmount } from "./lib/units.ts"
import { openCustomNode, openWallet } from "./wallet.ts"

const EP = process.env.EP as string
const { CODE_SHA256, SPEC } = process.env
const isPrivate = !!(CODE_SHA256 || SPEC)
const genesis = await client.genesisHash()
const PUBLIC = "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534"
if (isPrivate) {
  if (process.env.DRY_RUN) console.log("     DRY RUN: not a private chain")
  else if (new URL(EP).hostname !== "127.0.0.1" || genesis === PUBLIC)
    throw new Error(`not a private chain on this computer: ${EP}, genesis ${genesis}`)
  console.log(`     node ${EP}, genesis ${genesis}`)
  const code = (await client.call("state_getStorage", ["0x3a636f6465", genesis])) as string
  const sha = createHash("sha256")
    .update(Buffer.from(code.slice(2), "hex"))
    .digest("hex")
  const { specVersion } = (await client.call("state_getRuntimeVersion", [])) as {
    specVersion: number
  }
  if (sha !== CODE_SHA256 || String(specVersion) !== SPEC)
    throw new Error(`not the runtime asked for (CODE_SHA256, SPEC): ${sha}, spec ${specVersion}`)
  console.log(`     genesis code ${sha}, spec ${specVersion}`)
}

const SITE = process.env.SITE ?? "https://testnet.siltapp.io/portal-next/#/stake"
const wallet = await openWallet("stakesite")
const { ctx, url, shot, check, finish } = wallet
const account = await makeAccount(wallet, "Staker")
const { own, tab } = account

if (isPrivate) {
  await openCustomNode(tab, url)
  await tab.getByPlaceholder("wss://…").fill(EP)
  await tab.getByPlaceholder("0x…").fill("")
  await tab.getByRole("button", { name: "Save network" }).click()
  await tab.getByRole("button", { name: "Confirm and save" }).waitFor()
  check("the node's genesis hash is shown", (await tab.getByText(genesis).count()) > 0, genesis)
  await tab.getByRole("button", { name: "Confirm and save" }).click()
  await tab.getByText("Network saved").waitFor()

  const chain = await stakingChain(client)
  const least = chain.minValidatorBond > 1_000_000_000n ? chain.minValidatorBond : 1_000_000_000n
  console.log(`     ${chain.validatorCount} active at most, ${formatAmount(least, 9)} SILT each`)
  const there = (await validators(client, chain.activeEra)).length
  for (let n = there; n < 4; n++) {
    const kp = Keypair.fromMnemonic(Keypair.generateMnemonic(24), CryptoType.MlDsa65Fixed)
    const its = kp.ss58Address
    await sendOrStop(
      check,
      `validator ${n}: fund`,
      funder,
      transferSilt(its, least + 1_000_000_000n)
    )
    await sendOrStop(check, `validator ${n}: bond`, kp, bond(least, "Stash"))
    await sendOrStop(check, `validator ${n}: offer to validate`, kp, {
      pallet: "Staking",
      name: "validate",
      params: { prefs: { commission: 0, blocked: false } },
    })
  }
}
await sendOrStop(check, "fund it with 3 SILT", funder, transferSilt(own, parseAmount("3")))

const me = async () => stakingAccount(client, own, (await stakingChain(client)).activeEra)
const line = (s: string) => s.replace(/\s+/g, " ").trim()
const said = async (page: Page) => line(await page.locator("main, #root").first().innerText())

const site = await ctx.newPage()
await site.setViewportSize({ width: 1440, height: 1100 })
if (isPrivate) {
  let swapped = 0
  await site.route(/\/assets\/index-[\w-]+\.js$/, async (route) => {
    const response = await route.fetch()
    const text = await response.text()
    const parts = text.split(PUBLIC)
    const hash = createHash("sha256").update(text).digest("hex")
    if (!swapped++)
      console.log(
        `     the page's code: SHA-256 ${hash}; its genesis hash, ${parts.length - 1} time(s)`
      )
    if (parts.length !== 2) throw new Error("the page's genesis hash isn't there exactly once")
    const body = parts.join(genesis)
    if (swapped === 1) {
      const now = /genesis:\s*["'`](0x[0-9a-f]{64})/.exec(body)?.[1]
      check("the page's genesis hash is now this chain's", now === genesis, now)
    }
    await route.fulfill({ response, body })
  })
  await site.routeWebSocket(/^wss:\/\/testnet-rpc\.siltnetwork\.org/, (ws) => {
    const node = new WebSocket(EP)
    const early: string[] = []
    ws.onMessage((m) => {
      if (node.readyState === 1) node.send(String(m))
      else early.push(String(m))
    })
    node.onopen = () => {
      for (const m of early) node.send(m)
    }
    node.onmessage = (e) => ws.send(String(e.data))
    node.onclose = () => ws.close()
    node.onerror = () => ws.close()
    ws.onClose(() => node.close())
  })
}
const opened = () => ctx.waitForEvent("page", { timeout: 30_000 })

/** The approval window: what it says, the end seen, then Approve; and what the chain made of it. */
const approve = async (name: string, next: Promise<Page>) => {
  const win = await next
  await win.setViewportSize({ width: 400, height: 600 })
  await win.getByTestId("review-fee").first().waitFor({ timeout: 45_000 })
  await win.waitForTimeout(2500)
  await shot(win, `${name}-approval`)
  console.log(`     ${name}: ${line(await win.getByTestId("review-details").innerText())}`)
  console.log(`     fee: ${line(await win.getByTestId("review-fee").first().innerText())}`)
  const button = win.getByRole("button", { name: "Approve", exact: true })
  for (let i = 0; i < 30 && !(await button.isEnabled()); i++) {
    await win.mouse.move(200, 300)
    await win.mouse.wheel(0, 5000)
    await win.waitForTimeout(500)
  }
  const nonce = await client.nonce(own)
  await button.click()
  const progress = win.locator("[data-testid=tx-progress][data-status=success]")
  const ok = await progress.waitFor({ timeout: 90_000 }).then(
    () => true,
    () => false
  )
  if (!win.isClosed()) {
    await shot(win, `${name}-result`)
    if (!ok) console.log(`     the window: ${line(await win.locator("#main").innerText())}`)
  }
  const done = JSON.parse(
    await tab.evaluate(async (who) => {
      const all = (await (globalThis as any).chrome.storage.local.get("siltActivity")).siltActivity
      return JSON.stringify(all?.[who]?.[0] ?? {})
    }, own)
  )
  console.log(
    `     ${name}: tx ${done.hash}, block ${done.blockNumber} ${done.blockHash}, ${done.status}`
  )
  check(`${name}: the wallet says Success`, ok)
  check(`${name}: one transaction`, Number(await client.nonce(own)) - Number(nonce) === 1)
  return win
}
const shut = async (win: Page) => {
  if (!win.isClosed()) await win.close()
}
const fill = async (amount: string) => {
  await site.getByLabel("Amount of SILT").fill(amount)
  await site.waitForTimeout(1500)
}
let silent = 0
let visits = 0
/** A new visit. The page should connect by itself; if not, its button must do so without a question. */
const back = async (again = false) => {
  visits++
  if (again) await site.reload()
  else {
    await site.goto("about:blank")
    await site.goto(SITE)
  }
  const mine = site.getByText("Free SILT", { exact: true })
  const alone = await mine.waitFor({ timeout: 15_000 }).then(
    () => true,
    () => false
  )
  if (alone) silent++
  else {
    await site.getByRole("button", { name: "Connect Silt Wallet" }).click()
    await mine.waitFor({ timeout: 30_000 })
  }
}

try {
  await site.goto(SITE)
  await site.getByText(/Validators: \d+ chosen for you/).waitFor({ timeout: 60_000 })
  await shot(site, "1-not-connected")

  let next = opened()
  await site.getByRole("button", { name: "Connect Silt Wallet" }).click()
  let win = await next
  await win.setViewportSize({ width: 400, height: 600 })
  await win.getByText("Staker", { exact: true }).click()
  await shot(win, "2-connect-approval")
  await win.getByRole("button", { name: /^Connect( \d+)?$/ }).click()
  await site.getByText("First stake takes two wallet approvals").waitFor({ timeout: 60_000 })
  check("connected, and the page says a first stake takes two approvals", true)
  await fill("2")
  await shot(site, "3-form")
  console.log(`     the page: ${(await said(site)).slice(0, 1800)}`)

  // the table, opened and closed again without choosing
  await site.getByRole("button", { name: "Choose validators myself" }).click()
  await site.waitForTimeout(1500)
  await shot(site, "4-table")
  const names = (await site.locator("tbody tr").allInnerTexts()).map(line)
  console.log(`     the table: ${names.join(" / ")}`)
  const waiting = site.getByText(/^Waiting \(\d+\)/)
  await waiting.click()
  await site.waitForTimeout(800)
  const more = (await site.locator("tbody tr").allInnerTexts()).map(line)
  console.log(`     waiting: ${more.join(" / ")}`)
  const all = [...names, ...more].join(" ")
  if (isPrivate)
    check("at least four validators to choose from", names.length + more.length >= 4, all)
  else check("validators by name", /Silt Testnet Validator \d/.test(all) && /Genesis/.test(all))
  await site.getByText(/^Active \(\d+\)/).click()
  await site.getByRole("button", { name: "Hide the validator table" }).click()

  next = opened()
  await site.getByRole("button", { name: "Stake 2 SILT", exact: true }).click()
  // the second request may come while the first result is still open, or reuse its window
  win = await approve("5-bond", next)
  const bonded = await me()
  check("2 SILT is staked", bonded?.active === parseAmount("2"), String(bonded?.active))
  // It waits behind the first result, in the same window: Close goes on to it. A person who shuts
  // the window instead has declined it, so that comes first.
  await site.waitForTimeout(3000)
  await shot(win, "5-bond-result-later")
  await shut(win)
  await site.getByText("Not sent: you declined in Silt Wallet.").waitFor({ timeout: 30_000 })
  await site.waitForTimeout(8000)
  await shot(site, "5-second-declined")
  const between = await me()
  console.log(`     declined: staked ${between?.active}, behind ${between?.targets?.length ?? 0}`)
  console.log(`     the page then: ${(await said(site)).slice(700, 1700)}`)
  await fill("0.1")
  await shot(site, "5-after-declined-form")
  const notYet = site.getByText(/Your stake isn’t earning yet/)
  const finishing = site.getByRole("button", { name: "Finish: stake behind the chosen validators" })
  check("declined: the page says the stake isn't earning", (await notYet.count()) === 1)
  await back(true)
  await site.waitForTimeout(2000)
  await shot(site, "5-unfinished-after-reload")
  check("the same after a reload", (await notYet.count()) === 1)
  check(
    "and nothing says it earns now",
    (await notYet.count()) === 1 && !(await site.getByText(/Earning now/).count())
  )
  next = opened()
  await finishing.click()
  win = await approve("5-finish", next)
  await shut(win)
  const finished = await me()
  check(
    "Finish only backs the validators",
    finished?.active === between?.active && (finished?.targets?.length ?? 0) > 0,
    `staked ${finished?.active}, behind ${finished?.targets?.length}`
  )
  await site.waitForTimeout(8000)
  await shot(site, "5-finished")
  check("and the warning is gone", !(await notYet.count()))
  // unstake, and the whole first stake again with both approved
  if (finished?.targets) await devSend(account.kp, chill())
  await sendOrStop(check, "unstaked by the script", account.kp, unbond(between?.active ?? 0n))
  await back()
  await site.getByText("First stake takes two wallet approvals").waitFor({ timeout: 60_000 })
  await fill("2")
  next = opened()
  await site.getByRole("button", { name: "Stake 2 SILT", exact: true }).click()
  win = await approve("5b-bond", next)
  // Close goes on to the second request, or it opens a new window when it arrives after that.
  const another = opened()
  another.catch(() => {})
  await win.waitForTimeout(3000)
  await win.getByRole("button", { name: "Close" }).click()
  await site.waitForTimeout(4000)
  await shot(site, "5b-second-waiting")
  check(
    "no warning and no Finish button while step 2 waits in the wallet",
    !(await notYet.count()) && !(await finishing.count())
  )
  console.log(`     the second request: ${win.isClosed() ? "a new window" : "the same window"}`)
  if (win.isClosed()) win = await another
  win = await approve("6-nominate", Promise.resolve(win))
  await shut(win)
  const first = (await me())?.targets ?? []
  check("validators are backed", first.length > 0, `${first.length}: ${first.join(", ")}`)
  await site.waitForTimeout(8000)
  await shot(site, "7-staked")

  // coming back
  await back()
  const behind = site.getByText(/Your stake is behind:/).locator("..")
  const named = async (when: string) => {
    const there = await behind.waitFor({ timeout: 15_000 }).then(
      () => true,
      () => false
    )
    check(`${when}: the page says whom the stake is behind`, there)
    if (there) console.log(`     ${line(await behind.innerText())}`)
  }
  await named("back on the page")
  await shot(site, "8-back")
  check("no 'chosen for you' any more", !(await site.getByText(/chosen for you/).count()))

  // other validators
  await site.getByRole("button", { name: /^(Change validators|Choose validators myself)$/ }).click()
  await site.waitForTimeout(1000)
  await shot(site, "9-change")
  await site
    .getByRole("checkbox", { name: /^Select / })
    .first()
    .click()
  next = opened()
  await site.getByRole("button", { name: "Stake behind 1 validator", exact: true }).click()
  win = await approve("10-nominate-own", next)
  await shut(win)
  const chosen = (await me())?.targets ?? []
  check("only the chosen validator is backed", chosen.length === 1, chosen.join())
  await back()
  await named("back again")
  /** Every part of the words in the bar is the topmost thing there. */
  const uncovered = async (words: string) => {
    const covered = await site.getByText(words, { exact: true }).evaluate((e) => {
      const b = e.getBoundingClientRect()
      let n = 0
      for (let x = b.left + 1; x < b.right; x += 3)
        if (!e.contains(document.elementFromPoint(x, (b.top + b.bottom) / 2))) n++
      return n
    })
    check(`"${words}" isn't covered`, covered === 0, `${covered} points`)
  }
  const table = async () => {
    const b = site.getByRole("button", { name: "Change validators" })
    check("Change validators is offered", (await b.count()) === 1)
    await b.click({ timeout: 5000 })
    await site.waitForTimeout(1000)
  }
  await table()
  const yours = site.locator("tbody tr", { hasText: "yours" })
  console.log(`     marked yours: ${(await yours.allInnerTexts()).map(line).join(" / ")}`)
  check("one validator is marked as yours", (await yours.count()) === 1)
  await shot(site, "11-yours")
  await uncovered("None selected")
  const box = await site.evaluate(() => {
    const t = document.querySelector("table")
    return [t?.scrollWidth ?? 0, t?.parentElement?.clientWidth ?? 0]
  })
  check("the table fits its box at 1440", box[0] <= box[1], box.join(" in "))

  // stop, then finish with validators picked in the table
  next = opened()
  await site.getByRole("button", { name: "Stop backing" }).click()
  win = await approve("11-stop", next)
  await shut(win)
  const stopped = await me()
  check("stopped: the SILT stays staked", !stopped?.targets && stopped?.active === parseAmount("2"))
  await notYet.waitFor({ timeout: 30_000 })
  await shot(site, "11-stopped")
  const boxes = site.getByRole("checkbox", { name: /^Select / })
  if (!(await boxes.first().isVisible()))
    await site.getByRole("button", { name: "Choose validators myself" }).click()
  // one is active on a private chain; the rest wait
  if (names.length < 3) await site.getByText(/^Waiting \(\d+\)/).click()
  await boxes.nth(1).click()
  await boxes.nth(2).click()
  await site.waitForTimeout(500)
  await shot(site, "11-two-picked")
  await uncovered("2 selected")
  // the page ignores this button until the transaction before it is confirmed
  await site.getByText("Done.", { exact: true }).waitFor({ timeout: 90_000 })
  next = opened()
  await finishing.click()
  win = await approve("11-finish-own", next)
  await shut(win)
  const two = (await me())?.targets ?? []
  check("Finish backs the two that were picked", two.length === 2, two.join())
  await shot(site, "11-back-own")

  // light and dark, wide and on a phone
  for (const scheme of ["light", "dark"] as const) {
    await site.emulateMedia({ colorScheme: scheme })
    // the page reads its colours when it loads
    await back(true)
    for (const [size, width, height] of [
      ["wide", 1440, 1100],
      ["phone", 390, 844],
    ] as const) {
      await site.setViewportSize({ width, height })
      await site.waitForTimeout(800)
      await shot(site, `12-${scheme}-${size}`)
      const over = await site.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
      check(`${scheme}, ${size}: nothing sticks out sideways`, over <= 0, `${over} px`)
    }
    await site.getByRole("button", { name: "Menu" }).first().click()
    await site.waitForTimeout(1200)
    await shot(site, `12-${scheme}-phone-menu`)
  }
  await site.emulateMedia({ colorScheme: null })
  await site.setViewportSize({ width: 1440, height: 1100 })
  await back(true)
  check("the page connects again by itself", silent === visits, `${silent} of ${visits}`)

  // everything back, the way the page offers it
  const free = (await siltBalance(client, own)).free
  await site.getByText("Unstake", { exact: true }).first().click()
  await site.getByRole("button", { name: "Max", exact: true }).click()
  await site.waitForTimeout(1500)
  await shot(site, "13-unstake-form")
  next = opened()
  await site.getByRole("button", { name: /^Unstake 2 SILT$/ }).click()
  win = await approve("14-unstake", next)
  await shut(win)
  const after = await me()
  const now = (await siltBalance(client, own)).free
  console.log(`     free ${formatAmount(free, 9)} → ${formatAmount(now, 9)} SILT`)
  check("nothing is staked any more", !after?.active, String(after?.active))
  await site.waitForTimeout(8000)
  await shot(site, "15-unstaked")
} catch (e) {
  check("the run", false, (e as Error).message)
  await shot(site, "failed").catch(() => {})
  console.log(`     the page: ${(await said(site).catch(() => "")).slice(0, 1500)}`)
}

try {
  const left = await me()
  if (left?.active) {
    if (left.targets) await devSend(account.kp, chill())
    await sendOrStop(check, "give back: unstake", account.kp, unbond(left.active))
  }
  await giveBack(check, account)
} catch (e) {
  check("give everything back", false, (e as Error).message)
}
const failed = await finish()
client.close()
console.log(failed ? `\n${failed} FAILED` : "\nthe Stake page works with the wallet")
process.exit(failed ? 1 : 0)
