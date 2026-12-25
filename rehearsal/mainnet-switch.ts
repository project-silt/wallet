// Launch day in the built extension. The browser plays rpc.siltnetwork.org and siltnetwork.org:
// first v1, then a stand-in for v2 mainnet (the testnet's answers with mainnet's name, genesis
// hash, record, offset and supply), and the signed genesis files. They are signed with a key made
// here, which only this run's copy of the build trusts (test-build.ts).
//
// Checks: the wallet waits for a valid signed file, refuses a chain that isn't the signed one and
// then moves by itself; a half-filled form is cleared and an open review stops (audit MS-1, MC-1);
// another chain behind the same server is refused; a higher sequence moves the wallet to a
// restarted mainnet and a lower one changes nothing (audit SG-4, SG-5). Moves 1 test SILT from
// FUNDER_SEED to the new wallet; the wallet signs nothing.
//
// H5=1 runs the same with the H5 rehearsal's name, height, supply and file format, to prove that
// test copies can be given them.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… [H5=1] [SHOTS=dir] node mainnet-switch.ts
import { generateKeyPairSync, sign } from "node:crypto"
import { devSend, funder, client as funds } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { testBuild } from "./test-build.ts"
import { createAccount, openWallet } from "./wallet.ts"

const V1 = "0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b"
const HASH = `0x${"ab".repeat(32)}`
const OTHER = `0x${"cd".repeat(32)}`
const BLOCK = "77".repeat(32)
const H5 = !!process.env.H5
const NAME = H5 ? "Silt v2 Rehearsal H5" : "Silt"
const HEIGHT = H5 ? 190_770 : 400_000
const FORMAT = H5 ? "silt-rehearsal-genesis-v1" : "silt-mainnet-genesis-v1"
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

// ---- the signed files ----
const { publicKey, privateKey } = generateKeyPairSync("ml-dsa-65" as never) as any
const EXT = testBuild(
  new URL("./.test-build", import.meta.url).pathname,
  publicKey.export({ type: "spki", format: "pem" }),
  H5 ? { format: FORMAT, name: NAME, height: HEIGHT } : {}
)
const signedFile = (sequence: number, genesis: string) => {
  const json = Buffer.from(
    `{"format":"${FORMAT}","sequence":${sequence},"chain":"silt-mainnet-v2","genesis_hash":"${genesis}","v1_genesis_hash":"${V1}","v1_height":${HEIGHT},"v1_block_400000_hash":"0x${BLOCK}","export_sha256":"${EXPORT}","raw_spec_sha256":"${"55".repeat(32)}"}\n`
  )
  return { json, sig: sign(null, json, privateKey) }
}
let published: { json: Buffer | string; sig: Buffer | string } | undefined

let serving: "v1" | "v2" | "other" = "v1"
const open = new Set<{ close: () => Promise<void> }>()
const { ctx, tab, url, shot, check, finish } = await openWallet("mainnet", process.env.SHOTS, EXT)
for (const host of ["https://siltnetwork.org/", "https://raw.githubusercontent.com/"])
  await ctx.route(`${host}**`, (r) => {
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

await createAccount(tab, url)
await tab.goto(url("popup.html?embedded#/receive"))
const own = (await tab.getByTestId("address").innerText()).trim()
const funded = await devSend(funder, transferSilt(own, 1_000_000_000n))
check("fund the new account", funded.ok, funded.error)
funds.close()
const home = async () => {
  await tab.goto(url("popup.html?embedded#/"))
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
await home()
check("before launch: on the testnet", await sees("chain-status", /Silt testnet/))
check("and it says when mainnet starts", await sees("mainnet-notice", /Dec 19 \(block 400,001\)/))
await tab.waitForTimeout(3000)
await shot(tab, "mainnet-before")

// The server goes over first. Without a valid signed file the wallet waits on the testnet.
serving = "v2"
await home()
check("a new chain, no signed file: it waits", await sees("mainnet-notice", /Waiting for Silt/))
check("on the testnet", await sees("chain-status", /Silt testnet/))
await shot(tab, "mainnet-waiting")
published = { json: "<!doctype html>", sig: "<!doctype html>" }
await home()
check("a web page instead of the file: it waits", await sees("mainnet-notice", /Waiting for Silt/))
published = { ...signedFile(1, HASH), json: signedFile(1, OTHER).json }
await home()
check("a signature that doesn't fit: it waits", await sees("mainnet-notice", /Waiting for Silt/))
published = signedFile(1, OTHER)
await home()
check(
  "a signed file for another chain: not Silt mainnet",
  await sees("mainnet-notice", /This isn't Silt mainnet/)
)
check("still on the testnet", await sees("chain-status", /Silt testnet/))
await shot(tab, "mainnet-not-signed")
published = undefined
serving = "v1"

// Someone is practising when mainnet starts: a filled-in form here, an open review in a window.
const fillSend = async (page: typeof tab) => {
  await page.goto(url("popup.html?embedded#/send"))
  await page.reload()
  await page.getByLabel("To", { exact: true }).fill(funder.ss58Address, { timeout: 30_000 })
  await page.getByTestId("recipient-result").click()
  await page.getByLabel("Amount", { exact: true }).fill("0.25")
}
const other = await ctx.newPage()
await other.setViewportSize({ width: 400, height: 600 })
await fillSend(other)
await other.getByRole("button", { name: "Review", exact: true }).click()
await other.getByRole("button", { name: "Confirm and sign" }).waitFor({ timeout: 30_000 })
/** The network a finished review names (Confirm is on, so it really is ready to sign). */
const onReview = async (page: typeof tab) => {
  await page.getByRole("button", { name: "Confirm and sign", disabled: false }).waitFor()
  return (await page.getByTestId("review-network").innerText()).trim()
}
check("a review names the testnet", (await onReview(other)) === "Silt testnet")
await shot(other, "review-testnet")
await fillSend(tab)

serving = "v2"
published = signedFile(1, HASH)
check(
  "mainnet starts: the other window says so",
  await sees("mainnet-notice", /mainnet is live/i, 90_000)
)
check(
  "the half-filled payment is gone",
  (await tab.getByLabel("Amount", { exact: true }).count()) === 0 &&
    (await tab.getByLabel("To", { exact: true }).inputValue({ timeout: 10_000 })) === ""
)
await shot(tab, "form-cleared")
check(
  "the open review stops",
  await other
    .getByText(/network|chain/i)
    .filter({ hasNotText: /Network fee/ })
    .first()
    .waitFor({ timeout: 20_000 })
    .then(
      async () => (await other.getByRole("button", { name: "Confirm and sign" }).count()) === 0,
      () => false
    )
)
await shot(other, "review-stopped")
await other.getByRole("button", { name: "Close" }).click()
check(
  "and closing it leaves an empty form",
  (await other.getByLabel("To", { exact: true }).inputValue({ timeout: 10_000 })) === ""
)
await other.close()
await fillSend(tab)
await tab.getByRole("button", { name: "Review", exact: true }).click()
check("a new review names mainnet", (await onReview(tab)) === "Silt mainnet")
await shot(tab, "review-mainnet")
await home()
check("the wallet is on mainnet", await sees("chain-status", /Silt mainnet/))
check("and says so", await sees("mainnet-notice", /mainnet is live/i))
check("no testnet badge on mainnet", (await tab.getByTestId("network-badge").count()) === 0)
await tab.waitForTimeout(1500)
await shot(tab, "mainnet-live")
const saved = await tab.evaluate(
  async () => (await chrome.storage.local.get("siltMainnet")).siltMainnet as { genesis: string }
)
check("it remembers the genesis hash that passed", saved.genesis === HASH)
await tab.goto(url("popup.html?embedded#/settings"))
await tab.getByText("Advanced").click()
await tab.getByTestId("genesis-hash").first().scrollIntoViewIfNeeded()
check(
  "Settings shows the whole genesis hash",
  (await tab.getByTestId("genesis-hash").first().innerText()).trim() === HASH
)
await shot(tab, "settings-advanced")

// The server goes over to another chain: refused, on the open connection and on a new one.
await home()
await sees("chain-status", /Silt mainnet/)
serving = "other"
for (const ws of open) await ws.close()
check(
  "another chain after a reconnect is refused",
  await sees("not-connected", /another chain/, 40_000)
)
await home()
check("and by a fresh wallet window", await sees("not-connected", /another chain/, 40_000))
check("it never falls back to the testnet", (await tab.getByTestId("network-badge").count()) === 0)
await shot(tab, "mainnet-refused")
const kept = () =>
  tab.evaluate(
    async () =>
      (await chrome.storage.local.get("siltMainnet")).siltMainnet as {
        genesis: string
        sequence: number
      }
  )
check("and keeps the hash it accepted", (await kept()).genesis === HASH)

// The same sequence with another hash is ignored; a higher one is a restarted mainnet.
published = signedFile(1, OTHER)
await home()
await tab.waitForTimeout(5000)
check("the same sequence with another hash changes nothing", (await kept()).genesis === HASH)
published = signedFile(2, OTHER)
await home()
check(
  "a higher sequence moves it to the new chain",
  await sees("chain-status", /Silt mainnet/, 60_000)
)
check("and says mainnet was restarted", await sees("mainnet-notice", /was restarted/))
check("it keeps the new hash", (await kept()).genesis === OTHER && (await kept()).sequence === 2)
await shot(tab, "mainnet-restarted")
published = signedFile(1, HASH)
await home()
await tab.waitForTimeout(5000)
check("the old file again changes nothing", (await kept()).genesis === OTHER)
check("and it stays connected", await sees("chain-status", /Silt mainnet/))

const failed = await finish()
console.log(failed ? `\n${failed} FAILED` : "\nall mainnet checks passed")
process.exit(failed ? 1 : 0)
