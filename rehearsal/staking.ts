// D11 on the Silt v2 NPoS dev chain (npos.sh): drives the built wallet through staking, rewards,
// instant unstake, no auto-buy tab and a siltapp-style order through the dApp API, with a throwaway
// wallet. Fails on any failed check or page error.
//
//   ./npos.sh && EP=ws://127.0.0.1:29981 CHROMIUM=… node staking.ts
import { mkdirSync, readFileSync, rmSync } from "node:fs"
import { type BrowserContext, chromium, type Page } from "../node_modules/playwright-core/index.mjs"
import { alice, client, devSend, funder } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { siltBalance } from "./lib/reads.ts"
import { stakingAccount, stakingChain } from "./lib/staking.ts"

const EXT =
  process.env.EXT ?? new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname
const OUT = process.env.OUT ?? new URL("./screenshots-staking", import.meta.url).pathname
const PROFILE = new URL("./.chrome-profile-staking", import.meta.url).pathname
const NODE = process.env.EP ?? "ws://127.0.0.1:29981"
const PASSWORD = "test-wallet-password"
const G = 1_000_000_000n
rmSync(PROFILE, { recursive: true, force: true })
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

let n = 0
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-${name}.png` })
}
const settle = (page: Page, text: string | RegExp, timeout = 60_000) =>
  page.getByText(text).first().waitFor({ timeout })
const results: [string, boolean][] = []
const check = (name: string, ok: boolean, detail: unknown = "") => {
  results.push([name, ok])
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail, (_k, v) => (typeof v === "bigint" ? v.toString() : v))}`}`
  )
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const ctx: BrowserContext = await chromium.launchPersistentContext(PROFILE, {
  executablePath: process.env.CHROMIUM,
  headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  viewport: process.env.VIEWPORT
    ? {
        width: Number(process.env.VIEWPORT.split("x")[0]),
        height: Number(process.env.VIEWPORT.split("x")[1]),
      }
    : { width: 1180, height: 900 },
})
let [sw] = ctx.serviceWorkers()
sw ??= await ctx.waitForEvent("serviceworker")
const url = (p: string) => `chrome-extension://${new URL(sw.url()).host}/${p}`
const errors: string[] = []
ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`)))

// ---- wallet with one v2 account on the dev chain ----
const tab = await ctx.newPage()
for (const p of ctx.pages()) if (p !== tab) await p.close()
await tab.goto(url("onboarding.html"))
await tab.getByRole("button", { name: "Create a new account" }).click()
await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
await tab.getByLabel("Confirm password").fill(PASSWORD)
await tab.getByRole("button", { name: "Continue" }).click()
await tab.getByRole("heading", { name: "Your recovery phrase" }).waitFor()
const words = (await tab.locator("[data-testid=phrase] li").allInnerTexts()).map((t) =>
  t.replace(/^\d+\.\s*/, "").trim()
)
await tab.getByRole("button", { name: "I wrote them down" }).click()
for (const label of await tab
  .locator("label span")
  .filter({ hasText: /^Word \d+$/ })
  .allInnerTexts())
  await tab
    .getByLabel(label, { exact: true })
    .fill(words[Number(label.trim().replace(/^Word\s+/i, "")) - 1])
await tab.getByRole("button", { name: "Continue" }).click()
await tab.getByLabel("Name").fill("Staker")
await tab.getByRole("button", { name: "Create account" }).click()
await settle(tab, "Your wallet is ready")
await tab.goto(url("dashboard.html#/settings"))
await tab.getByLabel("Chain").selectOption("local")
await tab.getByLabel("Node address").fill(NODE)
await tab.getByRole("button", { name: "Save network" }).click()
await settle(tab, /spec \d+/)
await tab.goto(url("dashboard.html#/receive"))
const address = (await tab.getByTestId("address").innerText()).trim()
const r0 = await devSend(funder, transferSilt(address, 100n * G))
check(`funded the account from ${funder === alice ? "//Alice" : "FUNDER_SEED"}`, r0.ok, r0.error)

const onFatal = async (e: unknown) => {
  console.log("FAIL ", String(e).split("\n")[0])
  for (const p of ctx.pages())
    await p.screenshot({ path: `${OUT}/zz-failure-${ctx.pages().indexOf(p)}.png` }).catch(() => {})
  process.exit(1)
}
process.on("unhandledRejection", onFatal)
process.on("uncaughtException", onFatal)
const confirm = async (page: Page, title: string | RegExp) => {
  await settle(page, title)
  await page.getByRole("button", { name: "Confirm and sign" }).click()
  await settle(page, "Done. The transaction is in a block.", 90_000)
}

// ---- pay a silt_ receiving address (D3): silt/npos ML-DSA vector, decoded by the wallet ----
{
  const RECEIVING =
    "silt_AgQHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHR47Q4qOeF2M"
  const {
    default: init,
    decodeReceivingAddress,
    Keypair: K,
  } = (await import("../apps/extension/src/vendor/bittensor-core/bittensor_core_wasm.js")) as any
  await init({
    module_or_path: readFileSync(
      new URL("../apps/extension/public/bittensor_core_wasm_bg.wasm", import.meta.url)
    ),
  })
  const payee = K.fromHashedDescriptor(decodeReceivingAddress(RECEIVING), 42).ss58Address as string
  const before = (await siltBalance(client, payee)).free
  await tab.goto(url("dashboard.html#/send"))
  await tab.getByLabel("To").fill(RECEIVING)
  await tab.getByLabel("Amount").fill("2")
  await tab.getByRole("button", { name: "Review", exact: true }).click()
  await settle(tab, payee)
  check(
    "the review shows the silt_ address beside its account",
    (await tab.getByText(RECEIVING).count()) > 0
  )
  check(
    "no never-signed warning for a silt_ address",
    (await tab.getByText("has never sent a transaction").count()) === 0
  )
  await shot(tab, "send-silt-address-review")
  await tab.getByRole("button", { name: "Confirm and sign" }).click()
  await settle(tab, "Done. The transaction is in a block.", 90_000)
  await tab.getByRole("button", { name: "Close" }).click()
  const after = (await siltBalance(client, payee)).free
  check("a silt_ address is paid at its account", after - before === 2n * G, {
    payee,
    before,
    after,
  })
  await tab.goto(url("dashboard.html#/send"))
  await tab.getByLabel("To").fill(`tao_${RECEIVING.slice(5)}`)
  await tab.getByLabel("Amount").fill("1")
  await tab.getByRole("button", { name: "Review", exact: true }).click()
  check(
    "a tao_ address is refused",
    (await tab.getByText("That is a Bittensor address").count()) > 0
  )
  // W-M3: a plain SS58 that has never signed (here the sr25519 //Alice, refused on Silt v2)
  // gets a warning in the review; one that has signed (the funder) does not.
  for (const [who, warn] of [
    ["5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY", true],
    [funder.ss58Address, false],
  ] as const) {
    await tab.goto(url("dashboard.html#/send"))
    await tab.getByLabel("To").fill(who)
    await tab.getByLabel("Amount").fill("1")
    await tab.getByRole("button", { name: "Review", exact: true }).click()
    await settle(tab, "Network fee")
    if (warn) await shot(tab, "send-never-signed-warning")
    check(
      warn ? "a never-signed SS58 recipient is warned about" : "a recipient that has signed is not",
      (await tab.getByText("has never sent a transaction").count()) > 0 === warn
    )
    await tab.getByRole("button", { name: "Cancel" }).click()
  }
}

// ---- bond, then nominate ----
await tab.goto(url("dashboard.html#/stake"))
await settle(tab, "Amount to stake")
await tab.getByLabel("Amount to stake").fill("50")
await shot(tab, "stake-form")
await tab.getByRole("button", { name: "Review: stake, then nominate" }).click()
await settle(tab, "Stake 50 SILT for nominating")
await shot(tab, "stake-review")
await tab.getByRole("button", { name: "Confirm and sign" }).click()
await settle(tab, "Step 2 of 2", 90_000)
await settle(tab, /^Nominate 1 validator/)
await shot(tab, "nominate-review")
await tab.getByRole("button", { name: "Confirm and sign" }).click()
await settle(tab, "Done. The transaction is in a block.", 90_000)
await tab.getByRole("button", { name: "Close" }).click()
const chain = await stakingChain(client)
let me = await stakingAccount(client, address, chain.activeEra)
check("bonded 50 SILT", me?.active === 50n * G, me)
check("nominating the genesis validator", me?.targets?.length === 1, me?.targets)
await settle(tab, "Nominating 1 validator")
await shot(tab, "staking-summary")

// ---- rewards: wait for two era changes (fast runtime: 30 s eras) ----
const startEra = chain.activeEra
// Up to 15 minutes: silt-npos-single eras are about 6 minutes.
for (let i = 0; i < 300 && (await stakingChain(client)).activeEra < startEra + 2; i++)
  await sleep(3000)
await tab.reload()
// A long wait (testnet eras) outlasts the auto-lock: unlock again.
const unlock = tab.getByPlaceholder("Your wallet password")
await Promise.race([unlock.waitFor({ timeout: 10_000 }), settle(tab, "Rewards", 10_000)]).catch(
  () => {}
)
if (await unlock.count()) {
  await unlock.fill(PASSWORD)
  await tab.getByRole("button", { name: "Unlock" }).click()
}
await tab.getByRole("tab", { name: "Rewards" }).click()
await settle(tab, /SILT/, 60_000)
await shot(tab, "rewards")
const payout = tab.getByRole("button", { name: "Pay out" }).first()
if (await payout.count()) {
  await payout.click()
  await confirm(tab, /^Pay out era \d+ rewards/)
  await tab.getByRole("button", { name: "Close" }).click()
  check("paid out an era", true)
} else check("rewards were already paid (or none yet)", (await tab.getByText("paid").count()) > 0)

// ---- instant unstake ----
const before = (await siltBalance(client, address)).free
await tab.getByRole("tab", { name: "Unstake" }).click()
await tab.getByLabel("Unstake").fill("10")
await tab.getByRole("button", { name: "Review", exact: true }).click()
await confirm(tab, "Unstake 10 SILT")
await shot(tab, "unstake-done")
await tab.getByRole("button", { name: "Close" }).click()
const after = (await siltBalance(client, address)).free
check("10 SILT is free at once (minus the fee)", after - before > 9n * G, { before, after })
me = await stakingAccount(client, address, (await stakingChain(client)).activeEra)
check(
  "unstaked this era is recorded (forfeit)",
  (me?.unbondedThisEra ?? 0n) === 10n * G,
  me?.unbondedThisEra
)

// ---- a subnet with a book, for the order ----
// On a public test network, NETUID names an existing subnet instead (no sudo there).
let netuid = Number(process.env.NETUID ?? Number.NaN)
if (Number.isNaN(netuid)) {
  const reg = await devSend(alice, {
    pallet: "SubtensorModule",
    name: "register_network",
    params: { hotkey: alice.ss58Address },
  })
  check("//Alice registered a subnet", reg.ok, reg.error)
  const added = reg.events.find((e) => e.name === "NetworkAdded")?.fields as
    | unknown[]
    | Record<string, unknown>
    | undefined
  netuid = Number(Array.isArray(added) ? added[0] : Object.values(added ?? {})[0])
  await devSend(alice, { pallet: "SubtensorModule", name: "start_call", params: { netuid } })
}

// ---- no auto-buy: removed from Silt v2 (Lee, Dec 10). Chains built before then still have
// the pallet; the wallet must not offer it.
check("no auto-buy tab", (await tab.getByRole("tab", { name: "Auto-buy" }).count()) === 0)

// ---- a siltapp-style buy order through the dApp API ----
// Served by the browser as an allowed origin: the store build refuses local http sites.
await ctx.route("https://localnet.siltapp.io/**", (r) =>
  r.fulfill({ contentType: "text/html", body: "<!doctype html><title>siltapp test</title>" })
)
const site = await ctx.newPage()
await site.goto("https://localnet.siltapp.io")
await site.evaluate(
  `void (window.enabling = window.injectedWeb3["silt-wallet"].enable("siltapp test").then((i) => (window.injected = i)))`
)
const connect = await ctx.waitForEvent("page")
await settle(connect, "Connect a site")
await connect.getByRole("button", { name: "Connect" }).click()
await site.evaluate("window.enabling")
const genesis = ((await site.evaluate("window.injected.silt.network()")) as { genesisHash: string })
  .genesisHash
await site.evaluate(
  `window.statuses = []; void (window.order = window.injected.silt.submit(${JSON.stringify({
    address,
    genesisHash: genesis,
    call: {
      pallet: "OrderBook",
      method: "place_offer",
      args: {
        netuid,
        side: "Buy",
        amount: "1000000000",
        price: { n: 1, d: 20 },
        stake_to: null,
        from_hotkey: null,
        on_limit: "Rest",
      },
    },
    memo: "Buy alpha from siltapp",
  })}, (s) => window.statuses.push(s.status)))`
)
const win = await ctx.waitForEvent("page")
await settle(win, `Place buy order: 20 SN${netuid} at 0.05 SILT each, max 1 SILT`)
await shot(win, "dapp-order-review")
await win.getByRole("button", { name: "Confirm and sign" }).click()
const last = (await site.evaluate("window.order")) as {
  status: string
  events?: { name: string }[]
  error?: unknown
}
const statuses = (await site.evaluate("window.statuses")) as string[]
check("siltapp order is final", last.status === "final", last)
check(
  "statuses went awaiting-approval → submitted → in-block → final",
  statuses.join(",") === "awaiting-approval,submitted,in-block,final",
  statuses
)
check(
  "the order's events reached the page",
  !!last.events?.some((e) => e.name === "OfferPlaced" || e.name === "Trade"),
  last.events?.map((e) => e.name)
)

check("no page errors", errors.length === 0, errors)
await ctx.close()
client.close()
const failed = results.filter(([, ok]) => !ok)
console.log(`\n${results.length - failed.length}/${results.length} passed. Screenshots: ${OUT}`)
process.exit(failed.length ? 1 : 0)
