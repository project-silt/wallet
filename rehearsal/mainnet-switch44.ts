// Launch day in a 4.4 package (mainnet-switch.ts was 4.3's, when a new wallet sat on the
// testnet). The browser plays rpc.siltnetwork.org and siltnetwork.org: first v1, then a stand-in
// for v2 mainnet (the testnet's answers with mainnet's name, genesis hash, record, offset and
// supply), and the signed genesis files. They are signed with a key made here, which only this
// run's copy of the package trusts (test-build.ts; TEST_BUILD_FROM=<unpacked package>).
//
// 4.4 says nothing about mainnet starting: a new wallet is on mainnet and shows "Connecting to
// Silt…" until a chain passes every check in chain/mainnet.ts against a valid signed file. Checks:
// it waits with v1, with no file, a web page or a bad signature; a signed file for another chain
// is "This isn't Silt mainnet"; the right one makes it live by itself, with the genesis hash in
// Settings → Network; another chain behind the server later is refused and never swapped for
// the testnet; the same sequence with another hash changes nothing; a higher one is a restart,
// and a half-filled form is cleared (audit MS-1); a lower one afterwards changes nothing (SG-4,
// SG-5). Moves 1 test SILT from FUNDER_SEED to the new wallet; the wallet signs nothing.
//
//   CHROMIUM=… FUNDER_SEED=… TEST_BUILD_FROM=dir [SHOTS=dir] node mainnet-switch44.ts
import { generateKeyPairSync, sign } from "node:crypto"
import { devSend, funder, client as funds } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { testBuild } from "./test-build.ts"
import { openWallet, startNew } from "./wallet.ts"

const V1 = "0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b"
const HASH = `0x${"ab".repeat(32)}`
const OTHER = `0x${"cd".repeat(32)}`
const BLOCK = "77".repeat(32)
const NAME = "Silt"
const HEIGHT = 400_000
const FORMAT = "silt-mainnet-genesis-v1"
const le = (n: bigint, bytes: number) => {
  const b = Buffer.alloc(8)
  b.writeBigUInt64LE(n)
  return b.subarray(0, bytes).toString("hex")
}
const EXPORT = "ee".repeat(32)
const RECORD = `0x01${V1.slice(2)}${le(BigInt(HEIGHT), 4)}${BLOCK}${"00".repeat(32)}${EXPORT}${"00".repeat(32)}`
const RECORD_KEY = `0x${Buffer.from("silt:v2:predecessor").toString("hex")}`
const [offsetKey, mintedKey] = await (async () => {
  const c = await import(
    `${process.env.SILT_CORE_NODE ?? new URL("./.core-node", import.meta.url).pathname}/bittensor_core_wasm.js`
  )
  const { SiltClient } = await import("./lib/client.ts")
  const client = new SiltClient("wss://testnet-rpc.siltnetwork.org", c as never)
  const rt = await client.runtime()
  client.close()
  return ["SiltHeightOffset", "SiltMinted"].map(
    (item) => `0x${Buffer.from(rt.storageKey("SubtensorModule", item, [])).toString("hex")}`
  )
})()
/** 0.25 SILT for each v1 block, as the chain stores it: 100,000 SILT on mainnet */
const MINTED = `0x${le(BigInt(HEIGHT) * 250_000_000n, 8)}`

const { publicKey, privateKey } = generateKeyPairSync("ml-dsa-65" as never) as any
const EXT = testBuild(
  new URL("./.test-build-44", import.meta.url).pathname,
  publicKey.export({ type: "spki", format: "pem" })
)
const signedFile = (sequence: number, genesis: string) => {
  const json = Buffer.from(
    `{"format":"${FORMAT}","sequence":${sequence},"chain":"silt-mainnet-v2","genesis_hash":"${genesis}","v1_genesis_hash":"${V1}","v1_height":${HEIGHT},"v1_block_400000_hash":"0x${BLOCK}","export_sha256":"${EXPORT}","raw_spec_sha256":"${"55".repeat(32)}"}\n`
  )
  return { json, sig: sign(null, json, privateKey) }
}
let published: { json: Buffer | string; sig: Buffer | string } | undefined
let serving: "v1" | "v2" | "other" = "v1"
const fetched: string[] = []
const open = new Set<{ close: () => Promise<void> }>()
const { ctx, tab, url, shot, check, finish } = await openWallet("mainnet44", process.env.SHOTS, EXT)
for (const host of ["https://siltnetwork.org/", "https://raw.githubusercontent.com/"])
  await ctx.route(`${host}**`, (r) => {
    fetched.push(r.request().url())
    const kind = r.request().url().endsWith(".sig") ? "sig" : "json"
    return published
      ? r.fulfill({ body: published[kind], headers: { "access-control-allow-origin": "*" } })
      : r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" } })
  })
await ctx.routeWebSocket("wss://rpc.siltnetwork.org/**", (ws) => {
  open.add(ws)
  const up = new WebSocket("wss://testnet-rpc.siltnetwork.org")
  const queue: string[] = []
  up.onopen = () => {
    for (const m of queue) up.send(m)
  }
  up.onmessage = (e) => ws.send(String(e.data))
  ws.onClose(() => {
    open.delete(ws)
    up.close()
  })
  ws.onMessage((raw) => {
    const m = JSON.parse(String(raw)) as { id: number; method: string; params: unknown[] }
    const answer = (result: unknown) =>
      ws.send(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }))
    if (m.method === "chain_getBlockHash" && m.params[0] === 0)
      return answer(serving === "v1" ? V1 : serving === "v2" ? HASH : OTHER)
    if (m.method === "system_chain") return answer(NAME)
    if (m.method === "state_getStorage" && m.params[0] === RECORD_KEY) return answer(RECORD)
    if (m.method === "state_getStorage" && m.params[0] === offsetKey)
      return answer(`0x${le(BigInt(HEIGHT), 8)}`)
    if (m.method === "state_getStorage" && m.params[0] === mintedKey) return answer(MINTED)
    if (up.readyState === WebSocket.OPEN) up.send(String(raw))
    else queue.push(String(raw))
  })
})

// ---- a new wallet, as a person makes it: on mainnet by default ----
await tab.setViewportSize({ width: 1280, height: 800 })
await startNew(tab, url)
await tab.locator("div:has(> span > .notranslate) > button").click()
await tab.getByTestId("onboarding-backup-later-button").click()
await tab.waitForURL(/dashboard\.html#\/portfolio/)
const network = () =>
  tab.evaluate(async () => (await chrome.storage.local.get("siltNetwork")).siltNetwork)
check("a new wallet has no other network saved", (await network()) === undefined)
// the wallet's own record of the account (4.4's Receive lists accounts until one is clicked)
const own = await tab.evaluate(
  async () =>
    ((await chrome.storage.local.get("keyring")).keyring as { accounts: { address: string }[] })
      .accounts[0].address
)
const funded = await devSend(funder, transferSilt(own, 1_000_000_000n))
check("fund the new account on the testnet (the stand-in's state)", funded.ok, funded.error)
funds.close()

// the full-page portfolio: where "Connecting to Silt…" stands in for the balances
const home = async () => {
  await tab.goto(url("dashboard.html#/portfolio"))
  await tab.reload()
}
const sees = (id: string, text: RegExp, timeout = 30_000) =>
  tab
    .getByTestId(id)
    .filter({ hasText: text })
    .first()
    .waitFor({ timeout })
    .then(
      () => true,
      () => false
    )
const connecting = () => sees("connection-message", /Connecting to Silt…/)
/** It stays where it is, past the wallet's own once-a-minute look (MAINNET_POLL). */
const stays = async (what: string) => {
  await home()
  await tab.waitForTimeout(65_000)
  check(`${what}: still "Connecting to Silt…"`, await connecting())
  check(`${what}: nothing accepted`, (await accepted()) === undefined)
}
const accepted = () =>
  tab.evaluate(
    async () =>
      (await chrome.storage.local.get("siltMainnet")).siltMainnet as
        | { genesis: string; sequence: number }
        | undefined
  )

await home()
check('v1 still answers: "Connecting to Silt…"', await connecting())
check("no mainnet notice while v1 answers", (await tab.getByTestId("mainnet-notice").count()) === 0)
check("no testnet badge", (await tab.getByTestId("network-badge").count()) === 0)
await shot(tab, "1-v1")

serving = "v2"
await stays("a new chain, no signed file")
check(
  "the wallet looked for the file at siltnetwork.org and GitHub",
  fetched.some((u) => u.startsWith("https://siltnetwork.org/mainnet-genesis")) &&
    fetched.some((u) => u.startsWith("https://raw.githubusercontent.com/"))
)
published = { json: "<!doctype html>", sig: "<!doctype html>" }
await stays("a web page instead of the file")
published = { ...signedFile(1, HASH), json: signedFile(1, OTHER).json }
await stays("a signature that doesn't fit")
published = signedFile(1, OTHER)
await home()
check(
  'a signed file for another chain: "This isn\'t Silt mainnet"',
  await sees("mainnet-notice", /This isn't Silt mainnet/, 90_000)
)
check("nothing accepted", (await accepted()) === undefined)
await shot(tab, "2-not-signed")

// ---- the right file: live by itself ----
published = signedFile(1, HASH)
await home()
let took = 0
while (took < 120 && (await accepted())?.genesis !== HASH) {
  await tab.waitForTimeout(1000)
  took++
}
check(
  "the signed file: the wallet accepts the chain by itself",
  (await accepted())?.genesis === HASH,
  `${took} s`
)
await home()
const live = await tab
  .getByTestId("connection-message")
  .waitFor({ state: "detached", timeout: 60_000 })
  .then(
    () => true,
    () => false
  )
check('and "Connecting to Silt…" gives way to the portfolio', live)
check(
  "the account's 1 test SILT shows",
  await tab
    .getByText(/1\.00 SILT/)
    .first()
    .waitFor({ timeout: 30_000 })
    .then(
      () => true,
      () => false
    )
)
check(
  "no notice: a first start is not news",
  (await tab.getByTestId("mainnet-notice").count()) === 0
)
check("no testnet badge on mainnet", (await tab.getByTestId("network-badge").count()) === 0)
await tab.waitForTimeout(3000)
await shot(tab, "3-live")
const settings = await ctx.newPage()
await settings.setViewportSize({ width: 1280, height: 800 })
await settings.goto(url("dashboard.html#/settings/network"))
const shown = await settings
  .getByTestId("genesis-hash")
  .first()
  .innerText({ timeout: 30_000 })
  .catch(() => "")
check("Settings → Network shows the whole genesis hash", shown.trim() === HASH, shown.trim())
await shot(settings, "4-settings-network")
await settings.close()

// a half-filled payment while mainnet is live; it must not survive the restart below
const form = await ctx.newPage()
await form.setViewportSize({ width: 400, height: 600 })
await form.goto(url(`popup.html#/send?from=${own}`))
await form.getByTestId("token-picker-row").first().waitFor({ timeout: 30_000 })
await form.getByTestId("picker-token-name").getByText("SILT", { exact: true }).first().click()
const to = form.getByPlaceholder("Enter address")
await to.fill(funder.ss58Address, { timeout: 30_000 })
check("a payment half filled in", (await to.inputValue()) === funder.ss58Address)

// ---- another chain behind the server: refused, and never the testnet ----
serving = "other"
for (const ws of open) await ws.close()
await home()
check(
  'another chain after a reconnect: back to "Connecting to Silt…"',
  await sees("connection-message", /Connecting to Silt…/, 60_000)
)
check("it never falls back to the testnet", (await tab.getByTestId("network-badge").count()) === 0)
check("and keeps the hash it accepted", (await accepted())?.genesis === HASH)
await shot(tab, "5-other-chain")

// ---- the same sequence with another hash changes nothing; a higher one is a restart ----
published = signedFile(1, OTHER)
await home()
await tab.waitForTimeout(65_000)
check("the same sequence with another hash changes nothing", (await accepted())?.genesis === HASH)

published = signedFile(2, OTHER)
await home()
check(
  "a higher sequence: the wallet says mainnet was restarted",
  await sees("mainnet-notice", /Silt mainnet was restarted/, 120_000)
)
check(
  "it keeps the new hash",
  (await accepted())?.genesis === OTHER && (await accepted())?.sequence === 2
)
await form.waitForTimeout(3000)
check(
  "the half-filled payment is gone",
  !(await form
    .locator("input")
    .evaluateAll(
      (els, a) => els.some((e) => (e as HTMLInputElement).value === a),
      funder.ss58Address
    ))
)
await shot(form, "6-form-after-restart")
await form.close()
await shot(tab, "6-restarted")
published = signedFile(1, HASH)
await home()
await tab.waitForTimeout(65_000)
check("the old file again changes nothing", (await accepted())?.genesis === OTHER)
await home()
await tab.waitForTimeout(5000)
check("and it stays connected", (await tab.getByTestId("connection-message").count()) === 0)

const failed = await finish()
console.log(failed ? `\n${failed} FAILED` : "\nall launch-day checks passed")
process.exit(failed ? 1 : 0)
