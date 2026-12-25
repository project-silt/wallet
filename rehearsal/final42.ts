// The signing rehearsal for 4.2: loads the built extension in a new headless browser profile, makes
// a throwaway wallet, and sends, stakes, unstakes and answers a site on the testnet. Balances,
// stake, nonces and transactions are read from the chain by this script, not from the wallet.
// The recovery words are never printed and are covered in shots.
//
//   CHROMIUM=… EP=wss://testnet-rpc.siltnetwork.org FUNDER_SEED=… SHOTS=dir node final42.ts
//
// ONLY=send,closed,… runs just those sections. REUSE=profile folder goes on with the wallet a
// stopped run left behind, so its test SILT isn't lost (OWN: the account that holds it).
// GAP = not shown to work here, for the reason given. A GAP is never a pass.
import { randomBytes } from "node:crypto"
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { blake2b } from "@noble/hashes/blake2.js"
import { chromium, type Page } from "../node_modules/playwright-core/index.mjs"
import { CryptoType, client, devSend, funder, Keypair } from "./devtx.ts"
import { transferAlpha, transferSilt } from "./lib/calls.ts"
import { alphaPositions, lastPrice, orderBook, siltBalance, subnets } from "./lib/reads.ts"
import { encodeSiltAddress } from "./lib/siltAddress.ts"
import { stakingAccount, stakingChain } from "./lib/staking.ts"
import type { SiltCall } from "./lib/tx.ts"
import { startImport } from "./wallet.ts"

const { CHROMIUM, SHOTS, ONLY, REUSE, OWN } = process.env as Record<string, string>
const PASSWORD = "test-wallet-password"
/** the funder holds some of this subnet's alpha */
const NETUID = 8
const PASSWORD2 = "another-test-password"
const wants = (s: string) => !ONLY || ONLY.split(",").includes(s)
let failed = 0
const gaps: string[] = []
const check = (what: string, ok: boolean, detail: unknown = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail !== "" ? ` (${detail})` : ""}`)
  if (!ok) failed++
}
const gap = (what: string, why: string) => {
  console.log(`GAP  ${what}: ${why}`)
  gaps.push(what)
}
const heading = (s: string) => console.log(`\n== ${s}`)
const silt = (g: bigint) => `${Number(g) / 1e9}`
const hex = (b: Uint8Array) => `0x${Buffer.from(b).toString("hex")}`
/** The funder is shared: when another copy used its nonce first, nothing was sent. Try again. */
const fromFunder = async (call: SiltCall) => {
  for (let tries = 0; ; tries++)
    try {
      return await devSend(funder, call)
    } catch (e) {
      if (tries > 8 || ![1010, 1014].includes((e as { code?: number }).code ?? 0)) throw e
      await new Promise((done) => setTimeout(done, 9_000))
    }
}
const newKey = () => Keypair.fromSeed(new Uint8Array(randomBytes(32)), CryptoType.MlDsa65Fixed)

const ext =
  process.env.EXT ?? new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname
const manifest = JSON.parse(readFileSync(join(ext, "manifest.json"), "utf8"))
console.log(`version ${manifest.version}, permissions ${JSON.stringify(manifest.permissions)}`)
const work = REUSE ?? mkdtempSync(join(tmpdir(), "silt-signing42-"))
console.log(`profile ${work}`)
const ctx = await chromium.launchPersistentContext(work, {
  executablePath: CHROMIUM,
  headless: true,
  viewport: { width: 400, height: 600 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
})
// Cutting the line: with __cut set, the page's socket closes right after the transaction went out,
// and no new one opens for 20 seconds.
await ctx.addInitScript(() => {
  const Real = window.WebSocket
  let until = 0
  ;(window as any).WebSocket = class extends Real {
    constructor(url: string) {
      super(Date.now() < until ? "ws://127.0.0.1:9" : url)
    }
    send(data: string) {
      super.send(data)
      if (!String(data).includes("author_submit")) return
      const w = window as any
      w.__submits = (w.__submits ?? 0) + 1
      if (!w.__cut) return
      until = Date.now() + 20_000
      super.close()
    }
  }
})
const errors: string[] = []
ctx.on("weberror", (e) => errors.push(e.error().message))
let [sw] = ctx.serviceWorkers()
sw ??= await ctx.waitForEvent("serviceworker")
// 4.5.0: the second Confirm step is turned off here. These rehearsals predate it; confirm450
// and confirm450-live cover it.
await sw.evaluate(async () => {
  const { settings } = await chrome.storage.local.get("settings")
  await chrome.storage.local.set({ settings: { ...settings, confirmEveryTransaction: false } })
})
const url = (p: string) => `chrome-extension://${new URL(sw.url()).host}/${p}`
rmSync(SHOTS, { recursive: true, force: true })
mkdirSync(SHOTS, { recursive: true })
const tab: Page = await ctx.newPage()
const shot = (name: string, page = tab) =>
  page.screenshot({
    path: join(SHOTS, `${name}.png`),
    mask: [page.locator("span.notranslate")],
    maskColor: "#444444",
  })
const seen = (l: ReturnType<Page["locator"]>, timeout = 30_000) =>
  l
    .first()
    .waitFor({ timeout })
    .then(
      () => true,
      () => false
    )
const wide = { width: 1300, height: 900 }
const small = { width: 400, height: 600 }
const openPopup = async (route: string) => {
  const page = await ctx.newPage()
  await page.setViewportSize(small)
  await page.goto(url(`popup.html?embedded#${route}`))
  return page
}
const bal = async (a: string) => (await siltBalance(client, a)).free
const nonce = (a: string) => client.nonce(a)
/** The block a transaction is in, looking back from the newest one. */
const blockOf = async (hash: string | undefined) => {
  let at = await client.call<string>("chain_getBlockHash", [])
  for (let i = 0; i < 60 && hash; i++) {
    const { block } = await client.call<any>("chain_getBlock", [at])
    const here = block.extrinsics.some(
      (x: string) => hex(blake2b(Buffer.from(x.slice(2), "hex"), { dkLen: 32 })) === hash
    )
    if (here) return Number(block.header.number)
    at = block.header.parentHash
  }
}
type Entry = { hash: string; status: string; title: string; blockNumber?: number; error?: string }
const activity = async (address: string): Promise<Entry[]> =>
  sw.evaluate(
    async (a) => ((await chrome.storage.local.get("siltActivity")).siltActivity as any)?.[a] ?? [],
    address
  )
const until = async <T>(read: () => Promise<T>, ok: (v: T) => boolean, seconds = 120) => {
  let value = await read()
  for (const end = Date.now() + seconds * 1000; !ok(value) && Date.now() < end; ) {
    await new Promise((r) => setTimeout(r, 1500))
    value = await read()
  }
  return value
}

/** Press the button that signs, wait for the progress screen's own result, find it on chain. */
const sign = async (name: string, file: string, page = tab) => {
  const confirm = page.getByTestId("confirm-and-sign")
  await page
    .locator("[data-testid=confirm-and-sign]:not([disabled])")
    .waitFor({ timeout: 60_000 })
    .catch(() => {})
  await shot(`${file}-review`, page)
  const details = (await page.getByTestId("review-details").innerText()).replace(/\n+/g, " | ")
  console.log(`     review: ${details}`)
  check(`${name}: the review names the network`, details.includes("no value"))
  await confirm.click()
  const progress = page.getByTestId("tx-progress")
  await progress.waitFor({ timeout: 60_000 })
  await shot(`${file}-sent`, page)
  const done = await seen(page.locator("[data-testid=tx-progress][data-status=success]"), 90_000)
  await shot(`${file}-done`, page)
  check(`${name}: the wallet says Success`, done)
  const { hash } = (await activity(own))[0]
  const block = await blockOf(hash)
  console.log(`     tx ${hash}\n     block ${block ?? "not found"}`)
  check(`${name}: that transaction is on the chain`, block !== undefined)
  return hash
}

const accounts = () =>
  sw.evaluate(async () => {
    const all = (await chrome.storage.local.get(null)) as any
    return Object.values(all.keyring?.accounts ?? {}).map((a) => (a as { address: string }).address)
  })
const onboard = async () => {
  await startImport(tab, url)
  await shot("0-0-import")
  await tab.waitForTimeout(1500)
  for (const p of ctx.pages()) if (p !== tab) await p.close()
  await tab.goto(url("dashboard.html#/accounts/add"))
  await tab.getByText("New Silt account").click()
  await tab.locator("input[type=text]").first().fill("Final check")
  await tab.getByRole("button", { name: "Create", exact: true }).click()
  await tab.waitForTimeout(2500)
  await shot("0-a-create")
  await tab.getByTestId("mnemonic-acknowledge-button").click()
  const warning = "Anyone with these words controls your SILT. Clear your clipboard after pasting."
  check("the copy warning is by the words", await seen(tab.getByText(warning)))
  check("and the paper line", await seen(tab.getByText(/^Paper is safest/)))
  await shot("0-b-phrase")
  const words = (await tab.locator("span.notranslate").allInnerTexts()).map((w) => w.trim())
  await tab.locator("div:has(> span > .notranslate) > button").click()
  // without this the wallet goes on reminding, and the phrase can't be deleted
  await tab.getByText("I have backed up my recovery words").click()
  await tab.getByRole("button", { name: "Verify recovery words" }).click()
  for (const [i, word] of words.entries())
    await tab
      // a word can be in the phrase twice; a chosen one is off
      .getByRole("button", { name: word, exact: true, disabled: false })
      .first()
      .click({ timeout: 5_000 })
      .catch(() => {
        throw new Error(`word ${i + 1} can't be chosen`)
      })
  await tab.getByRole("button", { name: "Verify recovery words" }).click()
  await tab.waitForTimeout(3000)
  await tab
    .getByRole("button", { name: "Done", exact: true })
    .click({ timeout: 5_000 })
    .catch(() => {})
  await tab.waitForTimeout(2000)
}
const unlockAgain = async () => {
  await tab.goto(url("popup.html?embedded#/portfolio"))
  await tab.getByPlaceholder("Enter password").fill(PASSWORD)
  await tab.getByRole("button", { name: "Unlock", exact: true }).click()
  await tab.waitForTimeout(2000)
}

heading("Onboarding")
await tab.setViewportSize(wide)
await (REUSE ? unlockAgain() : onboard())
const own = OWN ?? (await accounts())[0]
check("the account is created", !!own, own)
await shot("0-c-home")
await tab.goto(url("dashboard.html#/portfolio/tokens"))
check("it says that this is the testnet", await seen(tab.getByText("This is the testnet")))
check("and has the testnet badge", await tab.getByTestId("network-badge").isVisible())

if (!REUSE) {
  // Staking needs 1 SILT, and what is left at the end goes back (the Max send).
  const FUND = BigInt(process.env.FUND ?? 1_700_000_000)
  const funded = await fromFunder(transferSilt(own, FUND))
  check(`funded with ${silt(FUND)} testnet SILT`, funded.ok, funded.error ?? "")
}

/** Through the send screens to the review: token, recipient, amount (undefined: Max). */
const openSend = async (
  to: string,
  amount?: string,
  pick?: (p: Page) => Promise<void>,
  token = (p: Page) => p.getByTestId("token-picker-row").first().click({ timeout: 30_000 })
) => {
  const page = await openPopup(`/send?from=${own}`)
  await token(page)
  if (pick) await pick(page)
  else {
    await page.getByPlaceholder("Enter address").fill(to)
    // the entry's own row, not the search field
    await page.waitForTimeout(1500)
    await page.keyboard.press("Enter")
  }
  if (amount) await page.locator("input").first().fill(amount, { timeout: 30_000 })
  else await page.getByRole("button", { name: "Max" }).click({ timeout: 30_000 })
  const review = page.locator("[data-testid=component-review-button]:not([disabled])")
  await review.waitFor({ timeout: 60_000 }).catch(async (e) => {
    await shot("send-form-stuck", page)
    console.log((await page.locator("body").innerText()).replace(/\n+/g, " | "))
    throw e
  })
  await shot("send-form", page)
  await review.click()
  return page
}
const payee = newKey()
const payeeSilt = encodeSiltAddress(payee.hashedDescriptor)
const payeeAccount = payee.ss58Address as string

if (wants("send")) {
  heading("Send to a pasted silt_ address")
  const was = [await bal(own), await bal(payeeAccount)]
  const page = await openSend(payeeSilt, "0.05")
  // Lee, Dec 17 (W7): a converted silt_ gets the same check as any 5… address Silt hasn't seen
  const stopSilt = page.getByTestId("unknown-recipient")
  check("a pasted silt_ Silt hasn't seen: the stop screen", await seen(stopSilt, 45_000))
  await stopSilt.getByText(/I've checked this address/).click()
  await stopSilt.getByRole("button", { name: "Continue" }).click()
  await sign("send 0.05", "1-send", page)
  const is = [await bal(own), await bal(payeeAccount)]
  console.log(
    `     sender ${silt(was[0])} → ${silt(is[0])}, receiver ${silt(was[1])} → ${silt(is[1])}`
  )
  check("the receiver got 0.05 SILT", is[1] - was[1] === 50_000_000n)
  check(
    "the sender paid 0.05 and a small fee",
    was[0] - is[0] > 50_000_000n && was[0] - is[0] < 60_000_000n
  )
  await page.close()
}

if (wants("alpha")) {
  heading("Send alpha")
  const free = async (a: string) =>
    (await alphaPositions(client, a)).find((p) => p.netuid === NETUID)?.free ?? 0n
  const given = await fromFunder(transferAlpha(own, NETUID, 100_000_000n))
  check(`given 0.1 alpha of subnet ${NETUID}`, given.ok, given.error ?? "")
  const was = [await free(own), await free(payeeAccount)]
  const alpha = async (p: Page) => {
    await p.goto(url("popup.html?embedded#/portfolio"))
    await p.evaluate(
      (q) => {
        location.hash = `/send/to?${q}`
      },
      String(new URLSearchParams({ from: own, tokenId: `testnet:substrate-dtao:${NETUID}` }))
    )
  }
  let page = await openSend(payeeSilt, "0.04", undefined, alpha)
  // 4.5.0 (BH-27, Lee's OK): a balance alone no longer makes an address "seen", so the payee that
  // has only received SILT gets the stop screen too
  const stopAlpha = page.getByTestId("unknown-recipient")
  check("an address that has only received: the stop screen", await seen(stopAlpha, 45_000))
  await stopAlpha.getByText(/I've checked this address/).click()
  await stopAlpha.getByRole("button", { name: "Continue" }).click()
  await sign("send 0.04 alpha", "1-alpha", page)
  await page.close()
  const is = [await free(own), await free(payeeAccount)]
  console.log(
    `     sender ${silt(was[0])} → ${silt(is[0])}, receiver ${silt(was[1])} → ${silt(is[1])} alpha`
  )
  check(
    "exactly 0.04 alpha moved",
    was[0] - is[0] === 40_000_000n && is[1] - was[1] === 40_000_000n
  )
  page = await openSend(funder.ss58Address, undefined, undefined, alpha)
  await sign("send Max alpha back", "1-alpha-max", page)
  await page.close()
  check("no alpha is left", (await free(own)) === 0n)
}

if (wants("addresses")) {
  heading("Recipients")
  const page = await openPopup(`/send?from=${own}`)
  await page.getByTestId("token-picker-row").first().click({ timeout: 30_000 })
  const field = page.getByPlaceholder("Enter address")
  const refused: [string, string][] = [
    ["a Polkadot address", "15oF4uVJwmo4TdGW7VfQxNLavjCXviqxT9S1MgbjMNHr6Sp5"],
    [
      "a 5… address with one wrong letter",
      payeeAccount.slice(0, -1) + (payeeAccount.endsWith("a") ? "b" : "a"),
    ],
    [
      "a silt_ address with one wrong letter",
      payeeSilt.slice(0, -1) + (payeeSilt.endsWith("a") ? "b" : "a"),
    ],
  ]
  for (const [what, address] of refused) {
    await field.fill(address)
    await page.waitForTimeout(1200)
    const text = (await page.locator("#main").innerText()).replace(/\s+/g, " ")
    await page.keyboard.press("Enter")
    await page.waitForTimeout(500)
    check(`${what} is refused`, page.url().includes("/send/to"), text)
    await shot(`2-refused-${refused.findIndex(([w]) => w === what)}`, page)
  }
  await page.close()

  const stranger = newKey().ss58Address as string
  const stopped = await openSend(stranger, "0.01")
  const stop = stopped.getByTestId("unknown-recipient")
  await stop.waitFor({ timeout: 45_000 })
  await stopped.waitForTimeout(800)
  await shot("2-stop", stopped)
  const back = stop.getByRole("button", { name: "Go back" })
  check("Go back has the focus", await back.evaluate((b) => b === document.activeElement))
  check(
    "Continue is off until the box is ticked",
    await stop.getByRole("button", { name: "Continue" }).isDisabled()
  )
  const before = await nonce(own)
  // Clicked from code, past the drawer: it must not sign.
  await stopped.getByTestId("confirm-and-sign").evaluate((b) => (b as HTMLButtonElement).click())
  await stopped.waitForTimeout(1500)
  check(
    "Confirm behind it signs nothing",
    !(await stopped.evaluate(() => (window as any).__submits)) && (await stop.isVisible())
  )
  await back.click()
  await stopped.waitForTimeout(1000)
  check(
    "Go back leaves the review, and nothing was sent",
    !stopped.url().includes("/confirm") && (await nonce(own)) === before
  )
  await stopped.close()

  await tab.goto(url("dashboard.html#/settings/address-book"))
  await tab.getByRole("button", { name: "Add a contact" }).click()
  const friend = newKey()
  await tab.getByPlaceholder("Contact name").fill("Friend")
  await tab
    .getByPlaceholder("Address", { exact: true })
    .fill(encodeSiltAddress(friend.hashedDescriptor))
  await tab.getByRole("button", { name: "Save" }).click()
  check(
    "a pasted silt_ address is saved as a contact",
    await seen(tab.getByText("New contact added"))
  )
  const toFriend = await openSend("", "0.01", async (p) => {
    await p.getByText("Friend").first().click({ timeout: 15_000 })
  })
  await toFriend
    .locator("[data-testid=confirm-and-sign]:not([disabled])")
    .waitFor({ timeout: 45_000 })
    .catch(() => {})
  await toFriend.waitForTimeout(1000)
  await shot("2-contact", toFriend)
  check(
    "a contact saved from a silt_ that Silt hasn't seen: the stop screen",
    await seen(toFriend.getByTestId("unknown-recipient"), 45_000)
  )
  await toFriend.close()
}

/** One payment whose page goes away, or loses its line, right after the transaction went out. */
const interrupted = async (name: string, file: string, act: (page: Page) => Promise<void>) => {
  const to = newKey()
  const account = to.ss58Address as string
  const before = await nonce(own)
  const page = await openSend(encodeSiltAddress(to.hashedDescriptor), "0.02")
  // a new key Silt hasn't seen: the stop screen first (Lee, Dec 17), as in "send"
  const stop = page.getByTestId("unknown-recipient")
  check(`${name}: the stop screen`, await seen(stop, 45_000))
  await stop.getByText(/I've checked this address/).click()
  await stop.getByRole("button", { name: "Continue" }).click()
  await page.locator("[data-testid=confirm-and-sign]:not([disabled])").waitFor({ timeout: 60_000 })
  await act(page)
  const entry = (
    await until(
      () => activity(own),
      (l) => l[0]?.title?.includes("0.02"),
      10
    )
  )[0]
  console.log(`     Activity just after: ${JSON.stringify(entry)}`)
  check(`${name}: Activity has it as pending`, entry.status === "pending", entry.status)
  return {
    page,
    finish: async () => {
      const last = (
        await until(
          () => activity(own),
          (l) => l.find((e) => e.hash === entry.hash)?.status !== "pending"
        )
      ).find((e) => e.hash === entry.hash)
      await shot(`${file}-result`, page.isClosed() ? tab : page)
      const after = await nonce(own)
      const got = await bal(account)
      console.log(`     tx ${entry.hash}\n     block ${await blockOf(entry.hash)}`)
      console.log(`     Activity at the end: ${JSON.stringify(last)}`)
      console.log(`     on-chain nonce ${before} → ${after}, receiver 0 → ${silt(got)} SILT`)
      check(`${name}: Activity shows it went through`, last?.status === "in-block", last?.status)
      check(
        `${name}: exactly one payment`,
        Number(after) - Number(before) === 1 && got === 20_000_000n
      )
    },
  }
}

if (wants("closed")) {
  heading("The popup is closed right after Confirm")
  const again = await openPopup("/portfolio")
  await again.waitForTimeout(3000)
  const run = await interrupted("closed popup", "3-closed", async (page) => {
    await page.getByTestId("confirm-and-sign").click()
    await page.waitForFunction(() => (window as any).__submits === 1, undefined, { polling: 5 })
    await page.close()
  })
  // Straight to the review, so it is there before the next block is.
  await again.evaluate(
    (query) => {
      location.hash = `/send/confirm?${query}`
    },
    String(
      new URLSearchParams({
        from: own,
        tokenId: "testnet:substrate-native",
        to: payeeAccount,
        amount: "20000000",
      })
    )
  )
  const waits = again.getByText(/still being confirmed/i)
  const saw = await seen(waits, 20_000)
  await shot("3-closed-reopened", again)
  const text = (await again.locator("#main").innerText()).replace(/\s+/g, " ")
  if (saw)
    check(
      "the reopened form waits for the first one",
      await again.getByTestId("confirm-and-sign").isDisabled(),
      text.slice(-200)
    )
  else if ((await activity(own))[0].status === "pending")
    check("the reopened form waits for the first one", false, text.slice(-200))
  else gap("the reopened form waits", "the first one was already in a block by then")
  await tab.goto(url("dashboard.html#/tx-history"))
  await run.finish()
  check(
    "the waiting form then opens by itself",
    !saw || (await seen(again.locator("[data-testid=confirm-and-sign]:not([disabled])"), 45_000))
  )
  await again.close()
  await tab.waitForTimeout(1500)
  await shot("3-closed-activity")
}

if (wants("cut")) {
  heading("The connection is cut right after sending")
  const run = await interrupted("cut line", "4-cut", async (page) => {
    await page.evaluate(() => ((window as any).__cut = true))
    await page.getByTestId("confirm-and-sign").click()
    await page.getByTestId("tx-progress").waitFor({ timeout: 30_000 })
    await page.waitForTimeout(1500)
    await shot("4-cut-waiting", page)
  })
  const text = (await run.page.locator("#main").innerText()).replace(/\s+/g, " ")
  console.log(`     the screen: ${text.slice(-420)}`)
  check(
    "it says sent, waiting, with the hash",
    /waiting for the result/.test(text) && /0x[0-9a-f]{64}/.test(text)
  )
  check("and offers no second try", !/Start again|Try again/.test(text))
  await run.finish()
  const since = Date.now()
  check(
    "the same screen then says Success",
    await seen(run.page.locator("[data-testid=tx-progress][data-status=success]"), 90_000)
  )
  console.log(`     ${Math.round((Date.now() - since) / 1000)} s after Activity knew it`)
  await shot("4-cut-result", run.page)
  check(
    "one transaction was given to the node",
    (await run.page.evaluate(() => (window as any).__submits)) === 1
  )
  await run.page.close()
}

const staked = async () =>
  (await stakingAccount(client, own, (await stakingChain(client)).activeEra))?.active ?? 0n
/** The stake buttons show while the pointer is on the token's row. */
const onRow = async (name: string) => {
  await tab.setViewportSize(wide)
  await tab.goto(url("dashboard.html#/portfolio/tokens"))
  const found = tab.locator(`button[aria-label="${name}"]:not([disabled])`).first()
  // the row is drawn again when its balance arrives, and the staked amount is read every 30 s
  await until(
    async () => {
      await tab.mouse.move(5, 5)
      await tab
        .locator("div.group", { has: tab.getByText("SILT", { exact: true }) })
        .first() // SILT's row: an alpha row has no SILT staking
        .hover({ timeout: 5_000 })
        .catch(() => {})
      return found.isVisible()
    },
    Boolean,
    60
  )
  return found
}

if (wants("stake")) {
  heading("Stake")
  const s0 = await staked()
  await (await onRow("Stake")).click()
  await tab.locator("input[inputmode=decimal]").first().fill("1", { timeout: 30_000 })
  await tab.getByRole("button", { name: "Select validator" }).click()
  await tab.getByTestId("validator-row").first().waitFor({ timeout: 30_000 })
  await tab.waitForTimeout(1000)
  await shot("5-stake-a-validators")
  // a waiting validator earns nothing, so neither the list nor the form shows a return for it
  const rows = tab.getByTestId("validator-row")
  const active = await rows
    .filter({ hasText: /Active/ })
    .first()
    .innerText()
  // while little SILT is staked no rate means anything: the list says so once, and shows none
  const noRate = await tab
    .getByText("APR: not meaningful yet, because little SILT is staked.")
    .count()
  check(
    "an active validator shows a yearly return, or the list says why none does",
    /\d%[\s\S]*Keeps/.test(active) !== noRate > 0,
    active.replace(/\n/g, " | ")
  )
  const waiting = rows.filter({ hasText: /Waiting/ }).first()
  if (await waiting.count()) {
    const text = await waiting.innerText()
    check("a waiting validator shows none", !/%/.test(text.split("Keeps")[0]), text)
    await waiting.click()
    check("nor does the form", await seen(tab.getByText("None while waiting")))
    await shot("5-stake-a-waiting")
    await tab.getByText("Return now", { exact: true }).locator("xpath=../../..").waitFor()
    // named, or an address if the validator gave no name
    await tab.getByText("Validator", { exact: true }).locator("xpath=following::button[1]").click()
    await rows.first().waitFor()
  }
  await rows.first().click()
  await tab.waitForTimeout(3000)
  await shot("5-stake-b-form")
  if (noRate)
    check("the form says so too", (await tab.getByText("Not meaningful yet").count()) === 1)
  const n0 = await nonce(own)
  await tab.getByRole("button", { name: "Review", exact: true }).click()
  await sign("stake 1", "5-stake-c")
  const s1 = await staked()
  console.log(`     stake ${silt(s0)} → ${silt(s1)} SILT, nonce ${n0} → ${await nonce(own)}`)
  check(
    "1 SILT is staked, with one signature",
    s1 === 1_000_000_000n && Number(await nonce(own)) - Number(n0) === 1
  )
  await tab.getByRole("button", { name: "Close", exact: true }).last().click()
}

if (wants("dapp")) {
  heading("A site")
  /** two more accounts, shared with the site and then removed */
  const spares = ["Spare one", "Spare two"]
  await tab.goto(url("dashboard.html#/settings/accounts"))
  const hasSpares = await seen(tab.getByText(spares[1], { exact: true }), 5000)
  // shown in the order they were added, so the last two are these, also in a wallet that has them
  for (const name of hasSpares ? [] : spares) {
    const had = (await accounts()).length
    await tab.setViewportSize(wide)
    await tab.goto(url("dashboard.html#/accounts/add"))
    await tab.getByText("New Silt account").click()
    await tab.locator("input[type=text]").first().fill(name)
    await tab.getByRole("button", { name: "Create", exact: true }).click()
    await tab.getByTestId("mnemonic-acknowledge-button").click()
    // ticked as backed up: the wallet doesn't change its password while one isn't
    await tab.locator("div:has(> span > .notranslate) > button").click()
    await tab.getByText("I have backed up my recovery words").click()
    await tab.getByTestId("mnemonic-skip-verification-button").click()
    await until(accounts, (l) => l.length > had, 20)
    await tab.waitForTimeout(1500)
  }
  const [spare1, spare2] = (await accounts()).slice(-2)
  check("two more accounts for the site", !!spare1 && !!spare2)
  const origin = "https://testnet.siltapp.io"
  const address = `${origin}/wallet-rehearsal-page`
  await ctx.route(address, (r) =>
    r.fulfill({ contentType: "text/html", body: "<!doctype html><title>site</title>" })
  )
  // a wallet a stopped run left behind can still be connected
  await sw.evaluate(() => chrome.storage.local.remove("siltSites"))
  const site = await ctx.newPage()
  await site.goto(address)
  const opened = () => ctx.waitForEvent("page", { timeout: 20_000 })
  let next = opened()
  await site.evaluate(
    'void (window.enabling = window.injectedWeb3["silt-wallet"].enable("Rehearsal").then((i) => { window.injected = i; return "ok" }, (e) => e.code))'
  )
  let win = await next
  await win.setViewportSize(small)
  await seen(win.getByText(origin))
  await win.waitForTimeout(1500)
  await shot("6-a-connect", win)
  check(
    "the connect window shows the site's address",
    (await win.getByTestId("request-origin").innerText()).includes(origin)
  )
  for (const name of ["Final check", ...spares]) await win.getByText(name, { exact: true }).click()
  await win.getByRole("button", { name: /^Connect( \d+)?$/ }).click()
  check("the site is connected", (await site.evaluate("window.enabling")) === "ok")
  const genesisHash = (
    (await site.evaluate("window.injected.silt.network()")) as { genesisHash: string }
  ).genesisHash

  type Answer = {
    id?: string
    status?: string
    txHash?: string
    blockNumber?: number
    error?: { code: string; message: string }
  }
  const ask = async (call: unknown, memo?: string, address = own) => {
    next = opened()
    await site.evaluate(
      `window.statuses = []; window.seen = []; window.ended = undefined; void (window.answer = window.injected.silt.submit(${JSON.stringify({ address, genesisHash, call, memo })}, (s) => { window.statuses.push(s.status); window.seen.push(s) }).catch((e) => ({ error: { code: e.code, message: e.message } })).then((r) => (window.ended = r)))`
    )
    win = await next
    await win.setViewportSize(small)
    return () => site.evaluate("window.answer") as Promise<Answer>
  }
  const approve = () => win.getByRole("button", { name: "Approve", exact: true })
  const closed = (page: Page) => until(async () => page.isClosed(), Boolean, 15)
  // Where the account's own rewards go: harmless, and only a staking account can ask for it.
  const remark = { pallet: "Staking", method: "set_payee", args: { payee: "Stash" } }

  let answer = await ask({
    pallet: "Staking",
    method: "bond",
    args: { value: "1", payee: "Staked", sneaky: 1 },
  })
  check(
    "extra arguments: the window says it was refused",
    await seen(win.getByText("Request refused"))
  )
  await win.waitForTimeout(500)
  await shot("6-b-bad-args", win)
  let got = await answer()
  check("and the site hears BadArgs", got.error?.code === "BadArgs", JSON.stringify(got))
  check("a request id can't be guessed", /^s\d+-[0-9a-f-]{36}$/.test(got.id ?? ""), got.id)
  await win.getByRole("button", { name: "Close" }).click()
  check("the window closes", await closed(win))

  const bonded = !!(await stakingAccount(client, own, (await stakingChain(client)).activeEra))
  const call = bonded ? remark : { pallet: "Staking", method: "chill", args: {} }
  let n0 = await nonce(own)
  answer = await ask(call, "Rehearsal request")
  await seen(win.getByTestId("review-details"))
  await win.waitForTimeout(6000)
  await shot("6-c-request", win)
  const text = (await win.locator("#main").innerText()).replace(/\s+/g, " ")
  console.log(`     the window: ${text}`)
  check(
    "the request window shows the site's address",
    (await win.getByTestId("request-origin").innerText()).includes(origin)
  )
  await win.getByRole("button", { name: "Cancel" }).click()
  got = await answer()
  check(
    "declining: the site hears Rejected, nothing is signed",
    got.error?.code === "Rejected" && (await nonce(own)) === n0,
    JSON.stringify(got)
  )
  await closed(win)

  answer = await ask(call, "Rehearsal request ".repeat(20).trim())
  await seen(win.getByTestId("confirm-hint"), 45_000)
  check(
    "Approve is off until the end has been seen",
    (await seen(win.getByTestId("confirm-hint"), 1000)) && (await approve().isDisabled())
  )
  await shot("6-d-scroll", win)
  await win.mouse.move(200, 300)
  await win.mouse.wheel(0, 5000)
  await win.waitForTimeout(800)
  check("and on once it has", await approve().isEnabled())
  await shot("6-e-end", win)
  n0 = await nonce(own)
  await approve().click()
  check(
    "the window says Success",
    await seen(win.locator("[data-testid=tx-progress][data-status=success]"), 90_000)
  )
  await shot("6-f-done", win)
  got = await answer()
  const statuses = await site.evaluate("window.statuses")
  console.log(
    `     tx ${got.txHash}, block ${await blockOf(got.txHash)}, nonce ${n0} → ${await nonce(own)}, statuses ${JSON.stringify(statuses)}`
  )
  check(
    "the site hears it went through, once",
    !got.error && Number(await nonce(own)) - Number(n0) === 1,
    JSON.stringify(got).slice(0, 300)
  )
  if (!win.isClosed()) await win.getByRole("button", { name: "Close" }).click()

  // The line is cut right after the site's transaction went out: it must hear "sent", never an error.
  answer = await ask(call)
  await seen(win.locator("[data-testid=review-fee]"), 45_000)
  await win.mouse.move(200, 300)
  await win.mouse.wheel(0, 5000)
  await win.waitForTimeout(800)
  n0 = await nonce(own)
  await win.evaluate(() => ((window as any).__cut = true))
  await approve().click()
  await seen(win.getByText("Sent, waiting for the result"))
  await win.waitForTimeout(1000)
  await shot("6-g-cut", win)
  const told = JSON.stringify(await site.evaluate("window.statuses"))
  check(
    "cut line: the site has only heard that it was sent",
    /^\["awaiting-approval",("awaiting-approval",)?"submitted"\]$/.test(told),
    told
  )
  got = await answer()
  console.log(
    `     tx ${got.txHash}, block ${await blockOf(got.txHash)}, nonce ${n0} → ${await nonce(own)}, statuses ${JSON.stringify(await site.evaluate("window.statuses"))}`
  )
  check(
    "and then that it went through, once",
    !got.error && Number(await nonce(own)) - Number(n0) === 1
  )
  if (!win.isClosed()) await win.getByRole("button", { name: "Close" }).click()
  await closed(win)

  answer = await ask(call)
  await seen(win.getByTestId("review-details"))
  await win.close()
  got = await answer()
  check(
    "closing the window tells the site Rejected",
    got.error?.code === "Rejected",
    JSON.stringify(got)
  )

  /** Everything the site can see of one request, once it has heard the last of it. */
  const ready = async () => {
    await seen(win.locator("[data-testid=review-fee]"), 45_000)
    await win.mouse.move(200, 300)
    await until(
      async () => {
        await win.mouse.wheel(0, 5000)
        return approve().isEnabled()
      },
      Boolean,
      30
    )
  }
  const statusesOf = () => site.evaluate("window.statuses") as Promise<string[]>

  // The window is closed right after Approve, once the transaction has left.
  answer = await ask(call)
  await ready()
  n0 = await nonce(own)
  await approve().click()
  await win.waitForFunction(() => (window as any).__submits === 1, undefined, { polling: 5 })
  await win.close()
  await until(statusesOf, (l) => l.includes("submitted"), 15)
  const atOnce = JSON.stringify(await statusesOf())
  check("closed after Approve: the site hears it was sent", atOnce.endsWith('"submitted"]'), atOnce)
  // No wallet page is open any more: the background has to look the result up by itself.
  await tab.goto("about:blank")
  got = await Promise.race([
    answer(),
    new Promise<Answer>((r) => setTimeout(() => r({ status: "no answer in 120 s" }), 120_000)),
  ])
  let all = await statusesOf()
  console.log(
    `     tx ${got.txHash}, block ${await blockOf(got.txHash)}, nonce ${n0} → ${await nonce(own)}, statuses ${JSON.stringify(all)}`
  )
  check(
    "and then nothing false, with one payment",
    got.status === "final" &&
      !all.some((x) => ["rejected", "dropped", "failed"].includes(x)) &&
      Number(await nonce(own)) - Number(n0) === 1,
    JSON.stringify(got).slice(0, 160)
  )

  // A call the chain refuses: the site hears "failed" once its block is final, not before.
  answer = await ask({ pallet: "OrderBook", method: "cancel_offer", args: { offer_id: "1" } })
  await ready()
  n0 = await nonce(own)
  await approve().click()
  let early = false
  let block: number | undefined
  await until(
    async () => {
      const list = await site.evaluate("window.seen")
      const last = (list as Answer[]).at(-1)
      block ??= last?.blockNumber
      return (await site.evaluate("window.ended")) as Answer | undefined
    },
    Boolean,
    180
  )
  got = await answer()
  const finalNumber = await client.finalizedNumber()
  early = !got.blockNumber || finalNumber < got.blockNumber
  console.log(
    `     tx ${got.txHash}, block ${got.blockNumber}, final ${finalNumber}, nonce ${n0} → ${await nonce(own)}, statuses ${JSON.stringify(await statusesOf())}`
  )
  check(
    "a refused call: failed, only once its block is final",
    got.status === "failed" && got.error?.code === "ChainError" && !early,
    JSON.stringify(got.error)
  )
  check("with the block named before that", block === got.blockNumber, block)
  await shot("6-k-refused-by-chain", win.isClosed() ? tab : win)
  if (!win.isClosed()) await win.close()

  // Closed at once, perhaps before it left: what the site hears must match the chain.
  answer = await ask(call)
  await ready()
  n0 = await nonce(own)
  await approve().click({ noWaitAfter: true })
  await win.close()
  got = await Promise.race([
    answer(),
    new Promise<Answer>((r) => setTimeout(() => r({ status: "no answer in 60 s" }), 60_000)),
  ])
  all = await statusesOf()
  await tab.waitForTimeout(15_000)
  const went = Number(await nonce(own)) - Number(n0)
  console.log(`     nonce ${n0} → ${n0 + went}, statuses ${JSON.stringify(all)}, tx ${got.txHash}`)
  check(
    "closed in the same moment: the site hears what the chain shows",
    went === 1 ? got.status === "final" : went === 0 && got.status === "rejected",
    JSON.stringify(got).slice(0, 160)
  )

  // An order that would leave part waiting: the best offer only fills some of it.
  const tops = (
    await Promise.all(
      (
        await subnets(client)
      ).map(async ({ netuid }) => ({
        netuid,
        best: (await orderBook(client, netuid)).asks[0],
      }))
    )
  ).filter((x) => x.best)
  const worth = (x: (typeof tops)[number]) =>
    (x.best.amount * BigInt(x.best.price.n)) / BigInt(x.best.price.d)
  const thin = tops.sort((a, b) => (worth(a) < worth(b) ? -1 : 1))[0]
  const amount = worth(thin) + 50_000_000n
  console.log(
    `     order: buy with ${silt(amount)} SILT on ${thin.netuid}, the best offer takes ${silt(worth(thin))}`
  )
  answer = await ask({
    pallet: "OrderBook",
    method: "place_offer",
    args: {
      netuid: thin.netuid,
      side: "Buy",
      amount: String(amount),
      price: { n: String(thin.best.price.n), d: String(thin.best.price.d) },
      stake_to: null,
      from_hotkey: null,
      on_limit: "Rest",
    },
  })
  // As soon as Approve can be pressed, the note has to be there, whatever was read last.
  const order = win.getByTestId("order-outlook")
  early = false
  await win.mouse.move(200, 300)
  const noted = await until(
    async () => {
      await win.mouse.wheel(0, 5000)
      const note = /waits on the order book/.test((await order.innerText().catch(() => "")) ?? "")
      if (
        !note &&
        (await approve()
          .isEnabled()
          .catch(() => false))
      )
        early = true
      return note
    },
    Boolean,
    45
  )
  console.log(
    `     the note: ${(await order.innerText().catch(() => "none")).replace(/\s+/g, " ")}`
  )
  check("the window says part of the order will wait", noted)
  check("Approve was never on before that note", !early)
  await shot("6-h-order", win)
  // Zoomed to 200%, the window shows a quarter of itself: all of it has to be reachable.
  await win.setViewportSize({ width: 200, height: 300 })
  await win.waitForTimeout(800)
  const reach = async (what: string, l: ReturnType<Page["locator"]>) => {
    await l.scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => {})
    // both ends of it: wider than the window means scrolling sideways, which has to get there
    const ends = await l.evaluate(async (e) => {
      const list: string[] = []
      for (const [block, inline] of [
        ["start", "start"],
        ["end", "end"],
      ] as const) {
        e.scrollIntoView({ block, inline })
        await new Promise((r) => setTimeout(r, 200))
        const b = e.getBoundingClientRect()
        const x = inline === "start" ? b.left + 2 : b.right - 2
        const y = block === "start" ? b.top + 2 : b.bottom - 2
        const top = document.elementFromPoint(x, y)
        const ok = x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight && !!top
        list.push(ok && (e.contains(top) || top?.contains(e)) ? "seen" : `${x},${y}`)
      }
      return list
    })
    check(`at 200% zoom ${what} can be reached`, ends.join() === "seen,seen", ends.join())
  }
  await reach("the site's address", win.getByTestId("request-origin"))
  await reach("what is signed", win.getByTestId("review-details"))
  await reach("the warning about the order", order)
  await reach("the fee", win.getByTestId("review-fee").first())
  await reach("Approve", approve())
  await shot("6-h-zoom-approve", win)
  await reach("Cancel", win.getByRole("button", { name: "Cancel" }))
  await shot("6-h-zoom-cancel", win)
  await win.setViewportSize(small)
  await win.getByRole("button", { name: "Cancel" }).click()
  got = await answer()
  check("declined: Rejected", got.error?.code === "Rejected", JSON.stringify(got))
  await closed(win)

  // 4.4.4 (W7 W443-2): a site can't send the rewards to an address it names. The wallet refuses
  // it before any window opens, so there is no stop screen or warning to reach here any more.
  const elsewhere = {
    address: own,
    genesisHash,
    call: {
      pallet: "Staking",
      method: "set_payee",
      args: { payee: { Account: newKey().ss58Address } },
    },
  }
  const pages = ctx.pages().length
  const refused = (await site.evaluate(
    `window.injected.silt.submit(${JSON.stringify(elsewhere)}).catch((e) => ({ error: { code: e.code, message: e.message } }))`
  )) as Answer
  check(
    "rewards to an address the site names: refused (BadArgs)",
    refused.error?.code === "BadArgs" &&
      /^Sites can only send staking rewards/.test(refused.error?.message ?? ""),
    JSON.stringify(refused)
  )
  await tab.waitForTimeout(1500)
  check("…before any window opens", ctx.pages().length === pages)

  const remove = async (name: string) => {
    await tab.goto(url("dashboard.html#/settings/accounts"))
    await tab.reload()
    // Talisman's folder introduction, shown until it is dismissed
    const intro = tab.getByRole("button", { name: "Get started" })
    if (await seen(intro, 3000)) {
      await tab.getByText("Don't show this again").click()
      await intro.click()
      await intro.waitFor({ state: "detached" })
    }
    const row = tab.locator("div:has(button)", { hasText: name }).last()
    await row.getByRole("button").last().click()
    await tab.getByText("Remove account", { exact: true }).click()
    await tab.getByRole("button", { name: "Remove", exact: true }).click()
    await until(accounts, (l) => l.length < before, 15)
  }
  let before = (await accounts()).length
  // Removed while its request is on the screen.
  answer = await ask(call, undefined, spare1)
  await seen(win.getByTestId("review-details"))
  await remove("Spare one")
  const noAccount = /no longer in Silt Wallet/
  check(
    "removed while its request is open: the window says so",
    await seen(win.getByText(noAccount), 10_000)
  )
  await shot("6-i-removed-open", win)
  const inTime = () =>
    Promise.race([
      answer(),
      new Promise<Answer>((r) => setTimeout(() => r({ status: "no answer in 10 s" }), 10_000)),
    ])
  got = await inTime()
  check(
    "and the site hears UnknownAccount",
    got.error?.code === "UnknownAccount",
    JSON.stringify(got)
  )
  if (!win.isClosed()) await win.close()
  // Removed while its request waits behind another one.
  before = (await accounts()).length
  await ask(call)
  await seen(win.getByTestId("review-details"))
  await site.evaluate(
    `void (window.answer = window.injected.silt.submit(${JSON.stringify({ address: spare2, genesisHash, call })}).catch((e) => ({ error: { code: e.code, message: e.message } })))`
  )
  await win.waitForTimeout(1000)
  await remove("Spare two")
  await win.getByRole("button", { name: "Cancel" }).click()
  check("removed while it waits: its window says so", await seen(win.getByText(noAccount), 15_000))
  await shot("6-j-removed-waiting", win)
  got = await inTime()
  check(
    "and the site hears UnknownAccount too",
    got.error?.code === "UnknownAccount",
    JSON.stringify(got)
  )
  if (!win.isClosed()) await win.close()
  await site.close()
}

if (wants("sites")) {
  heading("Connected Sites")
  const origin = "https://testnet.siltapp.io"
  const address = `${origin}/wallet-rehearsal-page`
  await ctx.route(address, (r) =>
    r.fulfill({ contentType: "text/html", body: "<!doctype html><title>site</title>" })
  )
  await sw.evaluate(() => chrome.storage.local.remove("siltSites"))
  const site = await ctx.newPage()
  await site.goto(address)
  const connect = async () => {
    const next = ctx.waitForEvent("page", { timeout: 20_000 })
    await site.evaluate(
      'void (window.enabling = window.injectedWeb3["silt-wallet"].enable("Rehearsal").then((i) => { window.injected = i; return "ok" }, (e) => e.code))'
    )
    const win = await next
    await win.getByText("Final check", { exact: true }).click()
    await win.getByRole("button", { name: /^Connect( \d+)?$/ }).click()
    return (await site.evaluate("window.enabling")) === "ok"
  }
  const shared = async () =>
    ((await site.evaluate("window.injected.accounts.get()")) as { address: string }[]).map(
      (a) => a.address
    )
  const stored = () =>
    sw.evaluate(async () =>
      Object.keys(((await chrome.storage.local.get("siltSites")).siltSites as object) ?? {})
    )
  check("the site is connected", await connect())
  check("and sees the account", (await shared()).join() === own)
  await tab.setViewportSize(wide)
  await tab.goto(url("dashboard.html#/settings/connected-sites"))
  await tab.getByText(origin).first().click()
  const toggle = tab.locator("label:has(input[type=checkbox])").first()
  await toggle.click()
  check(
    "switched off: the site sees no account",
    !(await until(shared, (l) => !l.length, 10)).length
  )
  await shot("7-a-site-off")
  await toggle.click()
  check(
    "switched on: it sees the account again",
    (await until(shared, (l) => !!l.length, 10)).join() === own
  )
  await shot("7-b-site-on")
  await tab.getByRole("button", { name: "Disconnect all sites" }).click()
  await tab.getByRole("button", { name: "Continue" }).click()
  check("Disconnect all sites: it sees none", !(await until(shared, (l) => !l.length, 10)).length)
  check("but it is still listed", (await stored()).join() === origin)
  check("it may ask again, and the user is asked", await connect())
  await sw.evaluate(async () => {
    const { siltSites } = await chrome.storage.local.get("siltSites")
    const more = { origin: "https://siltapp.io", name: "Silt", accounts: [], connectedAt: 1 }
    await chrome.storage.local.set({ siltSites: { ...(siltSites as object), [more.origin]: more } })
  })
  await tab.getByText("https://siltapp.io", { exact: true }).first().waitFor()
  await tab.waitForTimeout(800)
  await shot("7-c-two-sites")
  await tab.getByRole("button", { name: "Forget all sites" }).click()
  await tab.getByRole("button", { name: "Continue" }).click()
  check("Forget all sites forgets both", !(await until(stored, (l) => !l.length, 10)).length)
  await site.close()
}

if (wants("activity")) {
  heading("Activity")
  const [entry] = (await activity(own)).filter((e) => /^Send [\d.]/.test(e.title))
  if (!entry) gap("a transfer in Activity", "nothing was sent in this run")
  else {
    const page = await openPopup("/tx-history")
    const row = page
      .getByTestId("tx-history-row-transaction")
      // the row writes the address short, as silt_… when it is one
      // 4.4: the title leaves the amount to the right-hand column: "Send SILT to …"
      .filter({ hasText: entry.title.split(" to ")[0].replace(/ [\d.,]+ /, " ") })
      .first()
    await seen(row)
    await page.waitForTimeout(1500)
    await shot("8-activity-popup", page)
    const text = (await row.innerText()).replace(/\n+/g, " | ")
    console.log(`     ${text}`)
    check(
      "popup: the amount is in the row, apart from the title",
      /\| [−-]?0\.0\d+ (SILT|SN\d+)/.test(text)
    )
    check("popup: the title has no amount", !/^Send [\d.]/.test(text), text.split(" | ")[0])
    await page.close()
    await tab.setViewportSize(wide)
    await tab.goto(url("dashboard.html#/tx-history"))
    await tab.waitForTimeout(4000)
    await shot("8-activity-tab")
  }
}

if (wants("totals")) {
  heading("Every total of one account")
  // dear enough to show in a total of two decimals; the funder holds some after the trade tests
  const SUBNET = 2
  await fromFunder(transferAlpha(own, SUBNET, 100_000_000n))
  const s = await siltBalance(client, own)
  let total = Number(s.free + s.reserved) / 1e9
  const parts = [`${total} SILT`]
  for (const p of await alphaPositions(client, own)) {
    const price = (await lastPrice(client, p.netuid)) as { n: number; d: number }
    const alpha = Number(p.free + p.staked.reduce((sum, x) => sum + x.amount, 0n)) / 1e9
    total += (alpha * price.n) / price.d
    parts.push(`${alpha} SN${p.netuid} at ${price.n / price.d}`)
  }
  console.log(`     on chain: ${parts.join(" + ")} = ${total.toFixed(4)} SILT`)
  const name = "Final check"
  const numbers = (text: string) =>
    [...text.matchAll(/([\d,]+\.\d+)\s*SILT/g)].map((m) => Number(m[1].replaceAll(",", "")))
  const agrees = async (where: string, read: () => Promise<string>) => {
    // 4.4: a balance has 2 decimals, cut off, never rounded (Lee, as siltapp): 1.8360 is 1.83
    const ok = (text: string) => numbers(text).some((n) => n <= total + 1e-9 && total - n < 0.0101)
    const text = await until(() => read().catch(() => ""), ok, 25)
    const shown = (Math.floor(total * 100) / 100).toFixed(2)
    check(`${where}: ${shown} SILT`, ok(text), text.replace(/\s+/g, " ").slice(0, 90))
  }
  const repeats = async (where: string, page: Page) => {
    const text = (await page.locator("body").innerText()).replace(/[\u200e\s]+/g, " ")
    const twice = /([\d.,]+) SILT \(?([\d.,]+) SILT/.exec(text)
    check(
      `${where}: no price of SILT in SILT, and no amount twice`,
      // 4.4 writes a price as "1 ORCA = 2.301 SILT"; a stake of exactly 1.00 SILT (the testnet's
      // least) is an amount, not a price
      !/\b1 SILT = /.test(text) &&
        !(twice && Number(twice[1]).toFixed(2) === Number(twice[2]).toFixed(2)),
      twice?.[0] ?? ""
    )
  }
  await tab.setViewportSize(wide)
  await tab.goto(url("dashboard.html#/portfolio/tokens"))
  await agrees("dashboard, the big total", () =>
    tab.locator("span.fiat.font-bold").first().innerText()
  )
  await agrees("dashboard, Total value", () =>
    tab.getByText("Total value", { exact: true }).locator("xpath=../..").first().innerText()
  )
  await agrees("dashboard, the account in the list", () =>
    tab.getByRole("button", { name }).first().innerText()
  )
  const row = tab.getByText("SN2", { exact: false }).first()
  check("dashboard: the alpha has its own row", await seen(row))
  await tab.mouse.move(5, 5)
  await tab.waitForTimeout(1000)
  await shot("10-totals-dashboard")
  const pop = await openPopup("/portfolio")
  await agrees("popup, Total Portfolio", () =>
    pop.locator("span.fiat.font-bold").first().innerText()
  )
  await agrees("popup, the account in the list", () =>
    pop.getByText(name, { exact: true }).first().locator("xpath=ancestor::button[1]").innerText()
  )
  await shot("10-totals-popup", pop)
  await pop.getByText(name, { exact: true }).first().click()
  await agrees("popup, the account's Total", () =>
    pop.getByText("Total", { exact: true }).locator("xpath=..").first().innerText()
  )
  await shot("10-totals-popup-account", pop)
  await repeats("popup", pop)
  await pop.close()
  // the SILT page, with its own total, and a review
  await tab.goto(url(`dashboard.html#/portfolio/tokens/SILT?account=${own}`))
  await tab.waitForTimeout(3000)
  await shot("10-totals-silt")
  const send = await openSend(payeeSilt, "0.03")
  await send.waitForTimeout(4000)
  await shot("10-totals-send", send)
  await repeats("the send review", send)
  await send.close()
  await tab.goto(url("dashboard.html#/portfolio/tokens"))
  await tab.getByRole("button", { name: "Markets", exact: true }).first().click()
  const listed = await until(
    () => tab.locator("body").innerText(),
    (text) => tab.url().includes("/bittensor/subnets") && text.includes("SN2"),
    25
  )
  check("Markets opens the list of subnets", listed.includes("SN2"), tab.url())
}

if (wants("phrases")) {
  heading("Recovery phrases: rename and delete")
  const phrases = () =>
    sw.evaluate(async () => {
      const all = (await chrome.storage.local.get("keyring")) as any
      return (all.keyring?.mnemonics ?? []).map((m: { name: string }) => m.name) as string[]
    })
  const before = await phrases()
  const had = await accounts()
  await tab.setViewportSize(wide)
  await tab.goto(url("dashboard.html#/settings/mnemonics"))
  const menu = async (item: string) => {
    await tab.getByTestId("mnemonic-context-menu-trigger").first().click()
    await tab.getByText(item, { exact: true }).last().click()
  }
  await menu("Rename")
  await tab.getByPlaceholder("Choose a name").fill("Renamed phrase")
  await tab.getByRole("button", { name: "Rename", exact: true }).click()
  const named = await until(phrases, (l) => l.includes("Renamed phrase"), 10)
  check("the phrase is renamed", named.includes("Renamed phrase"), named.join())
  await tab.waitForTimeout(800)
  await menu("Delete")
  check(
    "the window says the words are gone for good",
    await seen(tab.getByText(/can't show these words again/))
  )
  const remove = tab.getByRole("button", { name: "Delete", exact: true })
  check("Delete is off until it is typed", await remove.isDisabled())
  await tab.waitForTimeout(800)
  await shot("9-phrase-delete")
  await tab.getByPlaceholder("Delete").fill("Delete")
  await remove.click()
  const left = await until(phrases, (l) => l.length < before.length, 10)
  check("the phrase is gone", left.length === before.length - 1 && !left.includes("Renamed phrase"))
  check("every account is still there", (await accounts()).join() === had.join())
  const was = await bal(payeeAccount)
  const page = await openSend(payeeSilt, "0.01")
  // 4.5.0 (BH-27): the payee has only received, so the stop screen comes first
  const stopAfter = page.getByTestId("unknown-recipient")
  check("again an address that has only received: the stop screen", await seen(stopAfter, 45_000))
  await stopAfter.getByText(/I've checked this address/).click()
  await stopAfter.getByRole("button", { name: "Continue" }).click()
  await sign("after its phrase is deleted, the account still signs", "9-send", page)
  check("and the money arrived", (await bal(payeeAccount)) - was === 10_000_000n)
  await page.close()
}

if (wants("unstake")) {
  heading("Unstake")
  const s1 = await staked()
  const b1 = await siltBalance(client, own)
  await (await onRow("Unstake")).click()
  await sign("unstake", "5-unstake")
  const s2 = await staked()
  const b2 = await siltBalance(client, own)
  console.log(
    `     stake ${silt(s1)} → ${silt(s2)} SILT, free ${silt(b1.free)} → ${silt(b2.free)}, held ${silt(b1.reserved)} → ${silt(b2.reserved)}, frozen ${silt(b2.frozen)}`
  )
  check("nothing is staked any more", s1 > 0n && s2 === 0n)
  await tab.getByRole("button", { name: "Close", exact: true }).last().click()
  gap("paying out rewards", "a new staker has none until an era has ended")
}

if (wants("network")) {
  heading("A custom node")
  const network = () =>
    tab.evaluate(
      async () => ((await (globalThis as any).chrome.storage.local.get()) as any).siltNetwork
    )
  await tab.setViewportSize(wide)
  await tab.goto(url("dashboard.html#/settings/general"))
  await tab.waitForTimeout(1500)
  check("no language choice", (await tab.getByText("Language").count()) === 0)
  await tab.goto(url("dashboard.html#/settings/network"))
  // 4.4: built-in networks are read-only; a node of one's own is "Custom node"
  await tab.getByTestId("network-select").locator("button").first().click()
  await tab.getByRole("option", { name: "Custom node", exact: true }).click()
  const genesis = tab.getByTestId("node-form").getByPlaceholder("0x…")
  await genesis.waitFor()
  const endpoint = process.env.EP ?? "wss://testnet-rpc.siltnetwork.org"
  const expected = await client.genesisHash()
  await tab.getByPlaceholder("wss://…").fill(`${endpoint}/`)
  await genesis.fill("")
  const was = JSON.stringify(await network())
  await tab.getByRole("button", { name: "Save network" }).click()
  const confirm = tab.getByRole("button", { name: "Confirm and save" })
  check("without a hash it shows the node's own, to confirm", await seen(confirm))
  await shot("8-a-found")
  const text = await tab.locator("body").innerText()
  check(
    "the hash is the testnet's, in full",
    /^0x[0-9a-f]{64}$/.test(expected) && text.includes(expected)
  )
  check("nothing is saved yet", JSON.stringify(await network()) === was)
  await confirm.click()
  const custom = await until(network, (n) => n?.id === "custom", 20)
  check("it is saved with that hash", custom?.id === "custom" && custom.genesis === expected)
  await tab.reload()
  check("and connects", await seen(tab.getByText(/^Runtime \d+, block/), 45_000))
  await shot("8-b-custom")
  // a hash of another chain is refused
  await genesis.fill(`0x${"ab".repeat(32)}`)
  await tab.getByRole("button", { name: "Save network" }).click()
  await tab.waitForTimeout(8000)
  await shot("8-c-other-chain")
  check(
    "a node on another chain isn't used",
    (await tab.getByText(/^Runtime \d+, block/).count()) === 0
  )
  await tab.getByTestId("network-select").getByRole("button").first().click()
  await tab
    .getByText(/^Silt testnet/)
    .last()
    .click()
  const back = await until(network, (n) => n?.id === "testnet", 20)
  check("back on the testnet", back?.id === "testnet")
  check("and connected", await seen(tab.getByText(/^Runtime \d+, block/), 45_000))
  await shot("8-d-testnet")
}

if (wants("password")) {
  heading("Password, lock and unlock")
  /** Changes when the stored password does; says nothing about the password itself. */
  const stored = () =>
    sw.evaluate(async () => JSON.stringify((await chrome.storage.local.get("password")).password))
  const change = async (from: string) => {
    await tab.goto(url("dashboard.html#/portfolio"))
    await tab.goto(url("dashboard.html#/settings/security-privacy-settings/change-password"))
    await tab.locator("input[type=password]").nth(0).fill(from)
    await tab.locator("input[type=password]").nth(1).fill(PASSWORD2)
    await tab.locator("input[type=password]").nth(2).fill(PASSWORD2)
    await tab.getByRole("button", { name: "Change password", exact: true }).click()
  }
  const original = await stored()
  await change("not-the-password")
  const claimed = await seen(tab.getByText("Password changed", { exact: true }), 6_000)
  await shot("7-a-wrong")
  check(
    "a wrong old password changes nothing, and it doesn't say it did",
    !claimed && (await stored()) === original
  )
  await change(PASSWORD)
  const said = await seen(tab.getByText("Password changed", { exact: true }))
  check(
    "the password changes, and has by the time the wallet says so",
    said && (await stored()) !== original
  )
  await shot("7-b-changed")
  let page = await openPopup("/portfolio")
  await page.getByRole("button", { name: "More" }).click()
  await page.waitForTimeout(800)
  await shot("7-c-menu", page)
  await page.getByText("Lock wallet").click()
  // the popup closes itself
  await until(async () => page.isClosed(), Boolean, 5)
  if (!page.isClosed()) await page.close()
  page = await openPopup("/portfolio")
  const unlock = page.getByRole("button", { name: "Unlock", exact: true })
  check("Lock wallet locks", await seen(unlock))
  await shot("7-d-locked", page)
  const field = page.getByPlaceholder("Enter password")
  await field.fill(PASSWORD)
  await unlock.click()
  await page.waitForTimeout(3000)
  check("the old password no longer unlocks", await unlock.isVisible())
  await field.fill(PASSWORD2)
  await unlock.click()
  check(
    "the new one does",
    await unlock.waitFor({ state: "hidden", timeout: 15_000 }).then(
      () => true,
      () => false
    )
  )
  await page.close()
}

if ((await bal(own)) > 2_000_000n) {
  heading("Max: what is left goes back")
  const before = await bal(own)
  const page = await openSend(funder.ss58Address)
  await sign("send Max", "8-max", page)
  const left = await siltBalance(client, own)
  console.log(
    `     sender ${silt(before)} → ${silt(left.free)} free, ${silt(left.reserved)} held by staking`
  )
  check("almost nothing is left", left.free < 5_000_000n)
  // the screen reads the balance again every 12 s: the amount that was sent must stay
  await page.waitForTimeout(15_000)
  const after = (await page.locator("body").innerText()).replace(/[\u200e\s]+/g, " ")
  check("the sent amount stays on the screen", !/Amount 0 SILT/.test(after), after.slice(0, 80))
  await page.close()
}

heading("End")
check("no uncaught errors", !errors.length, errors.join("; "))
await ctx.close()
rmSync(work, { recursive: true, force: true })
client.close()
console.log(
  `\n${failed} failed, ${gaps.length} not shown${gaps.length ? `: ${gaps.join("; ")}` : ""}`
)
process.exit(failed ? 1 : 0)
