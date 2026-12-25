// Pictures of every screen of the wallet, for the text and alignment pass of 4.3.2: the same
// account in the old package and the new one, so the pictures can be put side by side. Signs
// nothing in the wallet. SETUP=1 makes and funds the account first, GIVEBACK=1 empties it.
//
//   CHROMIUM=… EP=wss://… [FUNDER_SEED=…] SILT_CORE_NODE=dir KEEP=private-dir EXT=dir SHOTS=dir
//   [THEMES=estuary,opal,lagoon] [SIZES=1280x800,900x700] [ONLY=name,…] node polish44.ts
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import type { Locator, Page } from "../node_modules/playwright-core/index.mjs"
import { fund, giveBack, sendOrStop } from "./account42.ts"
import { CryptoType, client, devSend, funder, Keypair } from "./devtx.ts"
import { bond, chill, nominate, placeOffer, stakeAlpha, transferSilt, unbond } from "./lib/calls.ts"
import { toHex } from "./lib/client.ts"
import { alphaPositions, lastPrice, offersOf } from "./lib/reads.ts"
import { stakingAccount, stakingChain, validators } from "./lib/staking.ts"
import { parseAmount, priceToFraction } from "./lib/units.ts"
import { chooseTestnet, openRegisterSubnet, openWallet, PASSWORD } from "./wallet.ts"

const { KEEP, ONLY, THEMES, SIZES, SETUP, GIVEBACK } = process.env as Record<string, string>
const file = `${KEEP}/${process.env.NAME ?? "polish"}.phrase`
if (SETUP && !existsSync(file)) writeFileSync(file, Keypair.generateMnemonic(24), { mode: 0o600 })
const words = readFileSync(file, "utf8")
const kp = Keypair.fromMnemonic(words, CryptoType.MlDsa65Fixed)
const own: string = kp.ss58Address
const plain = (what: string, ok: boolean, detail = "") =>
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`)

if (SETUP === "unstaked") {
  // only an account that backs no one yet chooses a validator
  await sendOrStop(plain, "0.2 SILT", funder, transferSilt(own, parseAmount("0.2")))
  client.close()
  process.exit(0)
}
if (SETUP) {
  process.env.FUND = "2.6"
  process.env.BUY = "0.5"
  await fund(plain, own, 2)
  process.env.FUND = "0.1"
  process.env.BUY = "0.2"
  await fund(plain, own, 6)
  const chain = await stakingChain(client)
  const list = await validators(client, chain.activeEra)
  await sendOrStop(plain, "stake 1.2 SILT", kp, bond(parseAmount("1.2"), "Staked"))
  await sendOrStop(plain, "behind a validator", kp, nominate([list[0].stash]))
  const position = (await alphaPositions(client, own)).find((p) => p.netuid === 2)
  const hotkey = (await alphaPositions(client, funder.ss58Address))
    .flatMap((p) => p.staked)
    .find(() => true)?.hotkey
  console.log(`     ORCA ${position?.free}, a validator of the funder's: ${hotkey ?? "none"}`)
  if (process.env.HOTKEY)
    await sendOrStop(
      plain,
      "stake 0.1 ORCA",
      kp,
      stakeAlpha(process.env.HOTKEY, 2, parseAmount("0.1"))
    )
  const last = (await lastPrice(client, 2)) as { n: number; d: number }
  await sendOrStop(
    plain,
    "an order that waits",
    kp,
    placeOffer({
      netuid: 2,
      side: "Buy",
      amount: parseAmount("0.1234"),
      price: priceToFraction(((last.n / last.d) * 0.6).toFixed(4)),
      rest: true,
    })
  )
  await sendOrStop(plain, "a payment", kp, transferSilt(funder.ss58Address, 12_345_678n))
  client.close()
  process.exit(0)
}
if (GIVEBACK) {
  for (const o of await offersOf(client, own))
    await devSend(kp, {
      pallet: "OrderBook",
      name: "cancel_offer",
      params: { offer_id: BigInt(o.id) },
    })
  const s = await stakingAccount(client, own, (await stakingChain(client)).activeEra)
  if (s?.targets) await devSend(kp, chill())
  if (s?.active) await devSend(kp, unbond(s.active))
  await giveBack(plain, { own, kp, file })
  client.close()
  process.exit(0)
}

/** registered on testnet's subnet 2 with a validator's permit */
const SN2_VALIDATOR = "5DtYEoUv3WNY9hMgoZJRhYecXynrhznJZaxp4qhGgkPSPsKZ"
const wallet = await openWallet(`polish-${process.pid}`)
const { ctx, url, finish } = wallet
ctx.on("close", () => console.log("     the browser closed", new Date().toISOString()))
ctx.setDefaultTimeout(12_000)
// SAME_NAMES=1: the wallet reads one 32-letter name for every validator (W7, VN-3)
if (process.env.SAME_NAMES) {
  const hex = (t: string) => Buffer.from(t).toString("hex")
  const same = `80${hex("The Very Long Validator Name Ltd")}`
  // and the stake on subnet 2 is with a hotkey that one of them owns, so it has that name too
  const rt = await client.runtime()
  const identities = await client.storageMap<{ name: unknown }>(
    "SubtensorModule",
    "IdentitiesV2",
    []
  )
  const textOf = (n: unknown) =>
    String(n).startsWith("0x") ? Buffer.from(String(n).slice(2), "hex").toString() : String(n)
  const [stash] = identities.find(([, v]) => /^Silt Testnet Validator /.test(textOf(v?.name))) ?? []
  const account = String(Array.isArray(stash) ? stash.at(-1) : stash)
  const raw = (a: string) => toHex(rt.storageKey("SubtensorModule", "IdentitiesV2", [a])).slice(-64)
  const ownerKeys = (await alphaPositions(client, own))
    .flatMap((p) => p.staked)
    .map((p) => toHex(rt.storageKey("SubtensorModule", "Owner", [p.hotkey])))
  console.log(`     one name for all; ${ownerKeys.length} stake is with a hotkey of ${account}`)
  await ctx.routeWebSocket(/testnet-rpc/, (ws) => {
    const server = ws.connectToServer()
    const asked = new Set<unknown>()
    ws.onMessage((m) => {
      const { id, method, params } = JSON.parse(String(m))
      if (method === "state_getStorage" && ownerKeys.includes(params?.[0])) asked.add(id)
      server.send(m)
    })
    server.onMessage((m) => {
      const text = String(m).replace(
        new RegExp(`60${hex("Silt Testnet Validator ")}3[0-9]`, "g"),
        same
      )
      const answer = asked.size ? JSON.parse(text) : undefined
      ws.send(
        answer && asked.delete(answer.id)
          ? JSON.stringify({ ...answer, result: `0x${raw(account)}` })
          : text
      )
    })
  })
}
const sizes = (SIZES ?? "1280x800,900x700").split(",").map((s) => s.split("x").map(Number))
const themes = (THEMES ?? "estuary,opal,lagoon").split(",")
let theme = themes[0]
let taken = 0
const only = new Set((ONLY ?? "").split(",").filter(Boolean))
const wants = (name: string) => !only.size || [...only].some((o) => name.startsWith(o))

/** Words that hide secrets or change every time are the same in both runs; the pointer is away. */
const snap = async (page: Page, name: string) => {
  await page.waitForTimeout(250)
  await wallet.shot(page, `${theme}-${name}`)
  taken++
}
const wide = async (page: Page, name: string) => {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(400)
    await snap(page, `${name}-${width}`)
  }
  await page.setViewportSize({ width: 1280, height: 800 })
}
/** A validator's short address that isn't wholly inside every box that cuts its content. */
const cutAddresses = (page: Page) =>
  page.getByTestId("validator-address").evaluateAll(
    (all) =>
      all.filter((e) => {
        const box = e.getBoundingClientRect()
        for (let p = e.parentElement; p; p = p.parentElement)
          if (
            getComputedStyle(p).overflowX !== "visible" &&
            box.right > p.getBoundingClientRect().right + 1
          )
            return true
        return false
      }).length
  )
const missing: string[] = []
const check = (what: string, ok: boolean, said = "") => {
  console.log(`${ok ? "ok  " : "GAP "} ${what}${said && ` (${said})`}`)
  if (!ok) missing.push(what)
}
const step = async (name: string, run: () => Promise<void>) => {
  if (!wants(name)) return
  try {
    await run()
  } catch (e) {
    console.log(`GAP  ${theme} ${name}: ${(e as Error).message.split("\n")[0]}`)
    missing.push(`${theme} ${name}: ${(e as Error).message.split("\n")[0]}`)
    const page = ctx.pages().at(-1)
    if (page) await wallet.shot(page, `missing-${theme}-${name}`).catch(() => {})
  }
  for (const p of ctx.pages().slice(1)) await p.close().catch(() => {})
}
const open = async (path: string, wait = 2500, size = { width: 1280, height: 800 }) => {
  const page = await ctx.newPage()
  await page.setViewportSize(size)
  await page.goto(url(path))
  await page.waitForTimeout(wait)
  await page.mouse.move(2, 2)
  return page
}
const POPUP = { width: 400, height: 600 }
const popup = (route: string, wait = 2500) => open(`popup.html#${route}`, wait, POPUP)
const dash = (route: string, wait = 2500) => open(`dashboard.html#${route}`, wait)
const button = (page: Page | Locator, name: RegExp | string) =>
  page.getByRole("button", { name, exact: typeof name === "string" }).first()
const fillBoth = async (page: Page, a: string, b: string) => {
  const boxes = page.locator("input[type=password]")
  await boxes.nth(0).fill(a)
  await boxes.nth(1).fill(b)
}

// ---- first run, in a wallet of its own, in Estuary (the theme can't be chosen yet) ----
await step("first", async () => {
  const w = await openWallet(`polish-first-${process.pid}`)
  const page = await w.ctx.newPage()
  const save = async (name: string) => {
    await page.mouse.move(2, 2)
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(500)
      await w.shot(page, `${theme}-first-${name}-${width}`)
      taken++
    }
    await page.setViewportSize({ width: 1280, height: 800 })
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(w.url("onboarding.html"))
  await page.waitForTimeout(1500)
  await save("1-welcome")
  await page.getByTestId("onboarding-new-wallet-button").click()
  await page.waitForTimeout(800)
  await save("2-password")
  await fillBoth(page, "short", "other")
  await page.waitForTimeout(800)
  await save("2-password-mismatch")
  await fillBoth(page, PASSWORD, PASSWORD)
  await page.waitForTimeout(800)
  await save("2-password-filled")
  await page.getByTestId("onboarding-password-confirm-button").click()
  await page.getByTestId("onboarding-verify-button").waitFor()
  await page.waitForTimeout(800)
  await save("3-words-hidden")
  await page.locator("button.backdrop-blur-md").click()
  await page.mouse.move(2, 2)
  await page.waitForTimeout(800)
  await save("4-words-shown")
  await page.getByTestId("onboarding-verify-button").click()
  await page.waitForTimeout(1200)
  await save("5-verify")
  const skip = page.getByTestId("mnemonic-skip-verification-button")
  if (await skip.count()) await skip.click()
  else
    await page
      .getByText(/back up later/i)
      .first()
      .click()
  await page.waitForTimeout(4000)
  await save("6-portfolio")
  const pop = await w.ctx.newPage()
  await pop.setViewportSize(POPUP)
  await pop.goto(w.url("popup.html#/portfolio"))
  await pop.waitForTimeout(3500)
  await w.shot(pop, `${theme}-first-7-popup`)
  await page.goto(w.url("dashboard.html#/accounts/add?methodType=import&onboarded"))
  await page.waitForTimeout(1500)
  await save("8-import")
  await w.finish()
})

// ---- the account, imported ----
const tab = await ctx.newPage()
await tab.setViewportSize({ width: 1280, height: 800 })
await tab.goto(url("onboarding.html"))
await tab.getByTestId("onboarding-import-wallet-button").click()
await fillBoth(tab, PASSWORD, PASSWORD)
await tab.getByTestId("onboarding-password-confirm-button").click()
await tab.waitForURL(/accounts\/add/)
// 4.4: a new wallet is on mainnet; these pictures are of the testnet, so choose it as a person does
if (/testnet/.test(process.env.EP ?? "")) {
  const settings = await ctx.newPage()
  await chooseTestnet(settings, url)
  await settings.close()
}
await tab.goto(url("dashboard.html#/accounts/add/mnemonic"))
await tab.locator("input[type=text]").first().fill("Savings")
await tab.locator("textarea").first().fill(words)
await tab.getByTestId("phrase-account").waitFor()
await tab.waitForTimeout(3000)
// found on chain, or chosen: the one that says it is a new account
await tab.getByTestId("account-add-mnemonic-import-button").click()
await tab.waitForTimeout(4000)
await tab.goto(url("dashboard.html#/accounts/add/derived"))
await tab.locator("input[type=text]").first().fill("Everyday")
await tab.getByTestId("account-add-new-account-button").click()
await tab.getByTestId("mnemonic-acknowledge-button").click()
await tab.getByTestId("mnemonic-skip-verification-button").click()
await tab.waitForTimeout(3000)
for (const p of ctx.pages()) if (p !== tab) await p.close()
const keeper = tab

/** The wallet opened on an amount form, with both tokens chosen. */
const swapForm = async (page: Page, amount: string, tokens = ["SILT", "ORCA"]) => {
  await page
    .getByRole("button", { name: /^swap$/i })
    .first()
    .click()
  const modal = page.locator("#swap-modal")
  for (const [i, token] of tokens.entries()) {
    await modal.locator("button[aria-haspopup=dialog]").nth(i).click()
    const rows = page.locator("#swap-modal-token-picker").getByTestId("token-picker-row")
    await rows.first().waitFor()
    if (i) await page.waitForTimeout(400)
    await rows.getByText(token, { exact: true }).first().click()
    await page.waitForTimeout(700)
  }
  await modal.locator("#swap-amount-input").fill(amount)
  await page.waitForTimeout(3500)
  return modal
}
const review = async (page: Page, modal: Locator) => {
  await button(modal, /^review$/i).click()
  await modal.getByTestId("review").waitFor()
  await page.mouse.move(2, 2)
  await page.waitForTimeout(2500)
}

for (theme of themes) {
  await keeper.goto(url("dashboard.html#/settings/appearance"))
  await keeper.waitForTimeout(1200)
  await keeper
    .getByRole("button", { name: new RegExp(theme, "i") })
    .first()
    .click()
  await keeper.waitForTimeout(600)
  await step("appearance", async () => {
    await wide(await dash("/settings/appearance"), "appearance")
  })

  for (const [name, route, wait] of [
    ["portfolio", "/portfolio/tokens", 7000],
    ["asset-silt", "/portfolio/tokens/SILT", 5000],
    ["asset-orca", "/portfolio/tokens/ORCA", 5000],
    ["activity", "/tx-history", 4000],
    ["subnets", "/bittensor/subnets", 8000],
    ["subnet", "/bittensor/subnets/2", 9000],
    ["general", "/settings/general", 1500],
    ["accounts", "/settings/accounts", 2500],
    ["phrases", "/settings/mnemonics", 1500],
    ["address-book", "/settings/address-book", 1500],
    ["sites", "/settings/connected-sites", 1500],
    ["security", "/settings/security-privacy-settings", 1500],
    ["change-password", "/settings/security-privacy-settings/change-password", 1500],
    ["autolock", "/settings/security-privacy-settings/autolock", 1500],
    ["network", "/settings/network", 3000],
    ["about", "/settings/about", 1500],
    ["add", "/accounts/add", 1500],
    ["add-import", "/accounts/add?methodType=import", 1500],
    ["add-new", "/accounts/add/derived", 1500],
    ["add-words", "/accounts/add/mnemonic", 1500],
    ["add-file", "/accounts/add/json", 1500],
    ["add-watch", "/accounts/add/watched", 1500],
  ] as const)
    await step(name, async () => wide(await dash(route, wait), name))

  // below 1100 px the token's row has no buttons of its own: the same ones are above it
  await step("token-bar", async () => {
    for (const name of ["Send ORCA", "Stake", "Unstake", "Receive"]) {
      const page = await dash("/portfolio/tokens/ORCA", 6000)
      await page.setViewportSize({ width: 640, height: 400 })
      await page.waitForTimeout(500)
      let target = button(page, /^receive$/i)
      if (name !== "Receive") {
        const bar = page.getByRole("button", { name: "Dashboard" }).locator("xpath=..")
        for (const b of await bar.locator("button").all()) {
          await b.hover()
          await page.waitForTimeout(700)
          target = b
          if (await page.getByText(name, { exact: true }).last().isVisible()) break
          await page.mouse.move(2, 2)
          await page.waitForTimeout(300)
        }
      }
      const opened = ctx.waitForEvent("page", { timeout: 8000 }).catch(() => undefined)
      await target.click()
      const shown = page
        .locator("#StakingModalDialog, #copy-address-modal, [role=dialog]")
        .first()
        .waitFor({ timeout: 8000 })
        .then(
          () => page,
          () => undefined
        )
      const on = await Promise.any([opened, shown].map(async (x) => (await x) ?? Promise.reject()))
      await on.waitForTimeout(2500)
      await snap(on, `token-bar-${name.split(" ")[0].toLowerCase()}-640`)
      const said = (await on.locator("body").innerText()).replace(/\n+/g, " | ")
      check(`${theme} at 640 x 400, ${name} opens from the bar above`, true, said.slice(-160))
      if (on !== page) await on.close()
    }
  })
  if (process.env.SAME_NAMES)
    await step("token-names", async () => {
      const page = await dash("/portfolio/tokens/ORCA", 7000)
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height })
        await page.waitForTimeout(500)
        await snap(page, `token-names-${width}`)
        const rows = page.getByTestId("validator-address")
        const said = await rows.first().locator("..").innerText()
        const cut = await cutAddresses(page)
        check(
          `${theme} token page at ${width}: the long name and its whole address`,
          /^The Very Long/.test(said) && /5.{4}….{5}/.test(said) && !cut,
          `${said.replace(/\n+/g, "")}, ${cut} cut off`
        )
      }
    })
  await step("subnet-sell", async () => {
    const page = await dash("/bittensor/subnets/2", 7000)
    await page.getByRole("tab", { name: "Sell", exact: true }).click()
    await page.locator("#tao-swap-sell-tab").getByTestId("panel-amount").fill("0.05")
    await page.waitForTimeout(3000)
    await page.mouse.wheel(0, 900)
    await wide(page, "subnet-sell")
    await button(page.locator("#tao-swap-sell-tab"), /^sell$/i).click()
    await page.locator("#tao-swap-confirm-modal").getByTestId("review").waitFor()
    await page.waitForTimeout(2500)
    await wide(page, "subnet-confirm")
    await page.setViewportSize({ width: 400, height: 630 })
    await page.waitForTimeout(800)
    await snap(page, "subnet-confirm-400")
  })
  await step("register", async () => {
    const page = await dash("/bittensor/subnets", 7000)
    await openRegisterSubnet(page, url)
    await page.getByText("Price now").waitFor()
    await page.waitForTimeout(1500)
    await wide(page, "register")
  })
  await step("subnet-validators", async () => {
    const page = await dash("/bittensor/subnets/2", 7000)
    await page.getByRole("tab", { name: "Validators" }).click()
    await page.waitForTimeout(2500)
    await wide(page, "subnet-validators")
  })
  await step("receive", async () => {
    const page = await dash("/portfolio/tokens", 4000)
    await button(page, /^receive$/i).click()
    await page.waitForTimeout(2000)
    await wide(page, "receive-choose")
    const row = page.locator("#copy-address-modal").getByText("Savings").first()
    await row.locator("xpath=ancestor::div[.//button][1]").locator("button").first().click()
    await page.waitForTimeout(2000)
    await wide(page, "receive")
  })
  await step("swap", async () => {
    const page = await dash("/portfolio/tokens", 4000)
    const modal = await swapForm(page, "0.35")
    await wide(page, "swap")
    await review(page, modal)
    await wide(page, "swap-confirm")
  })
  await step("goes-to", async () => {
    const page = await dash("/portfolio/tokens", 4000)
    const modal = await swapForm(page, "0.35")
    await modal.getByRole("button", { name: "My unstaked balance" }).click()
    await page.waitForTimeout(1000)
    await wide(page, "goes-to")
    await page.getByRole("option").last().click()
    await page.waitForTimeout(800)
    await wide(page, "goes-to-chosen")
    const cut = await cutAddresses(page)
    check("no validator's address is cut off", !cut)
    await review(page, modal)
    await wide(page, "goes-to-confirm")
    const said = await page.getByTestId("review").innerText()
    check(
      "the review names the chosen validator",
      /your stake with/.test(said) && !/unstaked balance/.test(said),
      said.replace(/\n+/g, " | ")
    )
  })
  await step("swap-limit", async () => {
    const page = await dash("/portfolio/tokens", 4000)
    const modal = await swapForm(page, "0.35")
    await modal.getByText(/^at my price$/i).click()
    await page.waitForTimeout(800)
    await modal.locator("#swap-limit-input").fill("2.1")
    await page.waitForTimeout(2500)
    await wide(page, "swap-limit")
    await review(page, modal)
    await wide(page, "swap-limit-confirm")
  })
  await step("stake", async () => {
    const page = await dash("/portfolio/tokens/SILT", 5000)
    await page
      .locator(
        'button[aria-label="Stake"]:not([disabled]), button:has-text("Stake"), div.items-center.justify-end > div > button'
      )
      .first()
      .click()
    await page.locator("#StakingModalDialog input[inputmode=decimal]").first().fill("0.25")
    await page.waitForTimeout(2500)
    await wide(page, "stake")
    await page.mouse.move(2, 2)
    await page
      .locator("#StakingModalDialog")
      .getByRole("button", { name: /^review$/i })
      .click()
    await page.getByTestId("review-details").waitFor()
    await page.waitForTimeout(2500)
    await wide(page, "stake-confirm")
  })
  // what is staked: unstaking SILT, and staking and unstaking a subnet's tokens
  await step("positions", async () => {
    const page = await dash("/portfolio/tokens", 6000)
    await page.getByText("Silt network", { exact: true }).first().hover()
    await page.waitForTimeout(800)
    await snap(page, "portfolio-hover-1280")
    await page
      .getByRole("button", { name: /^unstake/i })
      .first()
      .click()
    await page.waitForTimeout(2500)
    await wide(page, "unstake")
  })
  for (const [name, label] of [
    ["alpha-stake", /^stake$/i],
    ["alpha-unstake", /^unstake$/i],
  ] as const)
    await step(name, async () => {
      const page = await dash("/bittensor/subnets/2", 7000)
      await page
        .getByRole("tab", { name: /positions/i })
        .first()
        .click()
      await page.waitForTimeout(1500)
      await wide(page, `${name}-positions`)
      await page.getByRole("button", { name: label }).last().click()
      await page.waitForTimeout(2500)
      await wide(page, name)
      const validator = page.getByRole("button", { name: /^5\w+…|Silt Testnet/ })
      if (name === "alpha-stake" && (await validator.count())) {
        await validator.first().click()
        await page.waitForTimeout(1500)
        await wide(page, `${name}-choose`)
        await page.getByTestId("token-picker-row").first().click()
        await page.waitForTimeout(800)
      }
      await page.locator("input[inputmode=decimal]").last().fill("0.0123456")
      await page.waitForTimeout(2000)
      await page
        .getByRole("button", { name: /^review$/i })
        .last()
        .click()
      await page.getByTestId("review-details").waitFor()
      await page.waitForTimeout(2500)
      await wide(page, `${name}-confirm`)
      await page.getByRole("button", { name: "Show exact values" }).click()
      await page.waitForTimeout(400)
      await snap(page, `${name}-confirm-exact`)
    })
  if (process.env.NAME)
    await step("stake-validators", async () => {
      const page = await dash("/portfolio/tokens/SILT", 5000)
      await page
        .getByRole("button", { name: /^stake/i })
        .first()
        .click()
      await page.waitForTimeout(2000)
      await page
        .locator("#StakingModalDialog")
        .getByRole("button", { name: /validator|Silt Testnet/i })
        .first()
        .click()
      await page.waitForTimeout(2500)
      await wide(page, "stake-validators")
    })
  await step("account-menu", async () => {
    const page = await dash("/settings/accounts", 2500)
    const folders = button(page, /^get started$/i)
    if (await folders.isVisible()) await folders.click()
    await page.waitForTimeout(600)
    await page
      .locator("div:has(button)", { hasText: "Everyday" })
      .last()
      .getByRole("button")
      .last()
      .click()
    await page.waitForTimeout(600)
    await snap(page, "account-menu-1280")
    await page.getByText(/^remove account$/i).click()
    await page.waitForTimeout(800)
    await snap(page, "account-remove-1280")
  })
  await step("phrase-menu", async () => {
    const page = await dash("/settings/mnemonics", 2500)
    await page.getByTestId("mnemonic-context-menu-trigger").first().click()
    await page.waitForTimeout(600)
    await snap(page, "phrase-menu-1280")
    await page.getByTestId("mnemonics-context-menu-item-backup").click()
    await page.waitForTimeout(800)
    await snap(page, "phrase-backup-1280")
    await page
      .getByTestId("mnemonic-acknowledge-button")
      .or(button(page, /^acknowledge/i))
      .first()
      .click()
    await page.locator("input[type=password]").fill(PASSWORD)
    await page.keyboard.press("Enter")
    await page.waitForTimeout(1500)
    await page.locator("button.backdrop-blur-md").click()
    await page.mouse.move(2, 2)
    await page.waitForTimeout(800)
    await wide(page, "phrase-words")
  })

  // ---- the popup ----
  for (const [name, route, wait] of [
    ["popup", "/portfolio", 6000],
    ["popup-tokens", `/portfolio/tokens?account=${own}`, 6000],
    ["popup-asset", `/portfolio/tokens/SILT?account=${own}`, 5000],
    ["popup-asset-orca", `/portfolio/tokens/ORCA?account=${own}`, 5000],
    ["popup-activity", "/tx-history", 4000],
    ["popup-accounts", "/manage-accounts", 2500],
    ["popup-learn", "/learn-more", 1500],
    ["popup-send", `/send?from=${own}`, 3000],
  ] as const)
    await step(name, async () => {
      const page = await popup(route, wait)
      await snap(page, name)
      const scrolled = await page.evaluate(() => {
        let moved = false
        for (const e of document.querySelectorAll("#main *"))
          if (
            e.scrollHeight > e.clientHeight + 10 &&
            /auto|scroll/.test(getComputedStyle(e).overflowY)
          ) {
            e.scrollTop = 99_999
            moved ||= e.scrollTop > 0
          }
        return moved
      })
      if (scrolled) await snap(page, `${name}-end`)
    })
  await step("popup-menu", async () => {
    const page = await popup("/portfolio", 4000)
    await page.locator("button").last().click()
    await page.waitForTimeout(1000)
    await snap(page, "popup-menu")
  })
  await step("popup-receive", async () => {
    const page = await popup("/portfolio", 4000)
    await button(page, /^receive$/i).click()
    await page.waitForTimeout(1800)
    await snap(page, "popup-receive-choose")
    const row = page.locator("#copy-address-modal").getByText("Savings").first()
    await row.locator("xpath=ancestor::div[.//button][1]").locator("button").first().click()
    await page.waitForTimeout(1800)
    await snap(page, "popup-receive")
  })
  await step("popup-swap", async () => {
    const page = await popup("/portfolio", 4000)
    const modal = await swapForm(page, "0.35")
    await snap(page, "popup-swap")
    await review(page, modal)
    await snap(page, "popup-swap-confirm")
    await page.setViewportSize({ width: 400, height: 630 })
    await page.waitForTimeout(800)
    await snap(page, "popup-swap-confirm-630")
  })
  // W7: the tallest reviews of both Confirm windows, in the smallest window, not scrolled
  if (only.has("confirm-tall"))
    await step("confirm-tall", async () => {
      const inView = async (page: Page, name: string) => {
        await page.setViewportSize({ width: 400, height: 630 })
        await page.waitForTimeout(1000)
        await snap(page, name)
        const top = (await page.getByTestId("row-scroll").last().boundingBox()) ?? {
          y: 0,
          height: 0,
        }
        const more = await page
          .getByTestId("more-below")
          .last()
          .boundingBox()
          .catch(() => null)
        const end = more?.y ?? top.y + top.height
        for (const text of ["Show exact values"]) {
          const boxes = await page
            .getByTestId("review")
            .getByText(text, { exact: true })
            .last()
            .boundingBox()
          check(
            `${name}: "${text}" in view`,
            !!boxes && boxes.y >= top.y && boxes.y + boxes.height <= end + 1
          )
        }
      }
      for (const side of ["buy", "sell"]) {
        const tokens = side === "buy" ? ["SILT", "ORCA"] : ["ORCA", "SILT"]
        const amount = side === "buy" ? "0.123456789" : "0.051234567"
        const page = await popup("/portfolio", 4000)
        await review(page, await swapForm(page, amount, tokens))
        await inView(page, `tall-swap-${side}`)
        const sub = await dash("/bittensor/subnets/2", 7000)
        await sub.getByRole("tab", { name: side === "buy" ? "Buy" : "Sell", exact: true }).click()
        const form = sub.locator(`#tao-swap-${side}-tab`)
        await form.getByTestId("panel-amount").fill(amount)
        await sub.waitForTimeout(3500)
        await button(form, new RegExp(`^${side}$`, "i")).click()
        await sub.locator("#tao-swap-confirm-modal").getByTestId("review").waitFor()
        await sub.mouse.move(2, 2)
        await sub.waitForTimeout(2500)
        await inView(sub, `tall-subnet-${side}`)
      }
    })
  await step("popup-send-flow", async () => {
    const page = await popup(`/send?from=${own}`, 3000)
    await page.getByTestId("token-picker-row").or(page.getByText("Silt testnet")).first().click()
    await page.waitForTimeout(1200)
    await page.locator("input").first().fill(funder.ss58Address)
    await page.waitForTimeout(1800)
    await snap(page, "popup-send-recipient")
    await page.keyboard.press("Enter")
    await page.waitForTimeout(1200)
    await page.locator("input").first().fill("0.1234567")
    await page.waitForTimeout(3500)
    await snap(page, "popup-send-amount")
    await page.getByTestId("component-review-button").click()
    await page.getByTestId("review-details").waitFor()
    await page.waitForTimeout(2500)
    const stop = page.getByTestId("unknown-recipient")
    if (await stop.isVisible()) {
      await snap(page, "popup-send-stop")
      await stop.getByText(/I've checked this address/).click()
      await button(stop, /^continue$/i).click()
      await page.waitForTimeout(1200)
    }
    await page.mouse.move(2, 2)
    await page.waitForTimeout(400)
    await snap(page, "popup-send-confirm")
  })
  await step("popup-send-token", async () => {
    const page = await popup(`/send?from=${own}`, 3000)
    await page.getByTestId("token-picker-row").filter({ hasText: "ORCA (SN2)" }).first().click()
    await page.waitForTimeout(1200)
    await page.locator("input").first().fill(funder.ss58Address)
    await page.waitForTimeout(1800)
    await snap(page, "popup-send-token-recipient")
    await page.keyboard.press("Enter")
    await page.waitForTimeout(1200)
    await page.locator("input").first().fill("0.0512345")
    await page.waitForTimeout(3500)
    await snap(page, "popup-send-token-amount")
    await page.getByTestId("component-review-button").click()
    await page.getByTestId("review-details").waitFor()
    await page.waitForTimeout(2500)
    const stop = page.getByTestId("unknown-recipient")
    if (await stop.isVisible()) {
      await snap(page, "popup-send-token-stop")
      await stop.getByText(/I've checked this address/).click()
      await button(stop, /^continue$/i).click()
      await page.waitForTimeout(1200)
    }
    await page.mouse.move(2, 2)
    await page.waitForTimeout(400)
    await snap(page, "popup-send-token-confirm")
    await page.setViewportSize({ width: 400, height: 630 })
    await page.waitForTimeout(800)
    await snap(page, "popup-send-token-confirm-630")
  })

  // ---- what a site asks for ----
  await step("site", async () => {
    const origin = "https://testnet.siltapp.io"
    const address = `${origin}/wallet-rehearsal-page`
    await ctx.route(address, (r) =>
      r.fulfill({ contentType: "text/html", body: "<!doctype html><title>site</title>" })
    )
    const site = await ctx.newPage()
    await site.goto(address)
    const next = () => ctx.waitForEvent("page", { timeout: 20_000 })
    let coming = next()
    await site.evaluate(
      'void (window.enabling = window.injectedWeb3["silt-wallet"].enable("Rehearsal").then((i) => { window.injected = i; return "ok" }, (e) => e.code))'
    )
    if (theme === themes[0]) {
      const win = await coming
      await win.setViewportSize(POPUP)
      await win.waitForTimeout(2000)
      await snap(win, "site-connect")
      await win.getByText("Savings", { exact: true }).click()
      await win.waitForTimeout(300)
      await snap(win, "site-connect-chosen")
      await win.getByRole("button", { name: /^Connect( \d+)?$/ }).click()
    } else coming.catch(() => {})
    await site.evaluate("window.enabling")
    const { genesisHash } = (await site.evaluate("window.injected.silt.network()")) as {
      genesisHash: string
    }
    const last = (await lastPrice(client, 2)) as { n: number; d: number }
    const list = await validators(client, (await stakingChain(client)).activeEra)
    const stranger = Keypair.fromSeed(
      new Uint8Array(32).fill(theme.length),
      CryptoType.MlDsa65Fixed
    ).ss58Address
    for (const [name, call, memo] of [
      [
        "site-order",
        {
          pallet: "OrderBook",
          method: "place_offer",
          args: {
            netuid: 2,
            side: "Buy",
            amount: "350000000",
            price: { n: last.n, d: last.d },
            stake_to: null,
            from_hotkey: null,
            on_limit: "Rest",
          },
        },
        undefined,
      ],
      [
        "site-sell",
        {
          pallet: "OrderBook",
          method: "place_offer",
          args: {
            netuid: 2,
            side: "Sell",
            amount: "51234567",
            price: { n: last.n, d: last.d },
            stake_to: null,
            from_hotkey: null,
            on_limit: "Cancel",
          },
        },
        "Sell a little ORCA",
      ],
      [
        "site-nominate",
        {
          pallet: "Staking",
          method: "nominate",
          args: { targets: list.slice(0, 7).map((v) => v.stash) },
        },
        "Step 2 of 2",
      ],
      [
        "site-nominate-one",
        { pallet: "Staking", method: "nominate", args: { targets: [list[0].stash] } },
        undefined,
      ],
      [
        "site-nominate-stranger",
        { pallet: "Staking", method: "nominate", args: { targets: [list[0].stash, stranger] } },
        undefined,
      ],
      [
        "site-bond",
        { pallet: "Staking", method: "bond", args: { value: "100000000", payee: "Staked" } },
        undefined,
      ],
      [
        "site-unbond",
        { pallet: "Staking", method: "unbond", args: { value: "123456789" } },
        undefined,
      ],
      ["site-chill", { pallet: "Staking", method: "chill", args: {} }, undefined],
      [
        "site-alpha-stake",
        {
          pallet: "SubtensorModule",
          method: "stake_alpha",
          args: { hotkey: SN2_VALIDATOR, netuid: 2, amount: "12345678" },
        },
        undefined,
      ],
      [
        "site-alpha-unstake",
        {
          pallet: "SubtensorModule",
          method: "unstake_alpha",
          args: { hotkey: SN2_VALIDATOR, netuid: 2, amount: "12345678" },
        },
        undefined,
      ],
      [
        "site-cancel",
        {
          pallet: "OrderBook",
          method: "cancel_offer",
          args: { offer_id: String((await offersOf(client, own))[0]?.id ?? 1) },
        },
        undefined,
      ],
      [
        "site-refused",
        {
          pallet: "Staking",
          method: "bond",
          args: { value: "1", payee: "Staked", sneaky: 1 },
        },
        undefined,
      ],
    ] as const) {
      if (only.size && !wants(name) && !only.has("site")) continue
      coming = next()
      await site.evaluate(
        `void window.injected.silt.submit(${JSON.stringify({ address: own, genesisHash, call, memo })}, () => {}).catch(() => {})`
      )
      const win = await coming
      await win.setViewportSize(POPUP)
      await win.waitForTimeout(6000)
      const stop = win.getByTestId("unknown-recipient")
      if (await stop.isVisible()) {
        await snap(win, `${name}-stop`)
        await stop.getByText(/I've checked this address/).click()
        await button(stop, /^continue$/i).click()
        await win.waitForTimeout(1500)
      }
      await snap(win, name)
      const names = win.getByRole("button", { name: "Show exact values" })
      if (/nominate|alpha/.test(name)) {
        check(`${name}: exact values in view`, await names.isVisible().catch(() => false))
        await names.click()
        await win.waitForTimeout(400)
        await snap(win, `${name}-exact`)
        await win.getByRole("button", { name: "Show rounded values" }).click()
      }
      if (name === "site-order" || name === "site-sell") {
        // W7: marked amounts and the button that shows every digit are seen without scrolling
        const exact = win.getByRole("button", { name: "Show exact values" })
        const inView = async (height: number) => {
          const box = await exact.boundingBox({ timeout: 5000 }).catch(() => null)
          return !!box && box.y >= 0 && box.y + box.height <= height
        }
        check(`${name}: exact values in view`, await inView(POPUP.height))
        // a window of 800 × 630 at 200%: nothing is approved before its end was seen
        await win.setViewportSize({ width: 400, height: 315 })
        await win.waitForTimeout(800)
        check(
          `${name}, at 200%: approved only after its end was seen`,
          await win.getByRole("button", { name: "Approve" }).isDisabled()
        )
        await exact.scrollIntoViewIfNeeded()
        await win.waitForTimeout(400)
        await snap(win, `${name}-zoom`)
        check(`${name}, at 200%: exact values can be reached`, await inView(315))
        await win.setViewportSize(POPUP)
        await win.getByRole("button", { name: "Show exact values" }).click()
        await win.waitForTimeout(400)
        await snap(win, `${name}-exact`)
      }
      await win.mouse.move(200, 300)
      await win.mouse.wheel(0, 5000)
      await win.waitForTimeout(700)
      await snap(win, `${name}-end`)
      await win.close()
      await site.waitForTimeout(1500)
    }
    // 4.4.4 (W7 W443-2): a site can't send the rewards to another account; the wallet refuses it
    // before any window opens
    const payee = { pallet: "Staking", method: "set_payee", args: { payee: { Account: stranger } } }
    const answer: string = await site.evaluate(
      `new Promise((done) => window.injected.silt.submit(${JSON.stringify({ address: own, genesisHash, call: payee })}, (s) => { if (s && s.error) done(s.error.code + ": " + s.error.message) }).then((r) => done(JSON.stringify(r)), (e) => done(String(e && e.code ? e.code + ": " + e.message : e))))`
    )
    check(
      "site-payee: refused before any window opens",
      /^BadArgs: Sites can only send staking rewards/.test(answer),
      answer
    )
  })
}

// locked, in the last theme
await step("login", async () => {
  const page = await popup("/portfolio", 3000)
  await page.locator("button").last().click()
  await page
    .getByText(/^lock wallet$/i)
    .first()
    .click()
})
if (wants("login")) {
  await new Promise((done) => setTimeout(done, 2500))
  const login = await popup("", 2500)
  await snap(login, "login")
}
console.log(`${taken} pictures`)
for (const m of missing) console.log(`GAP  ${m}`)
await finish()
client.close()
process.exit(0)
