// The H5 rehearsal in the built extension: a test copy with H5's key and values, the real H5
// server and the real signed files. Signs nothing.
//
//   CHROMIUM=… RPC=wss://… PEM=h5-test-genesis-public.pem [FILES=https://…/h5] [STAGE=restart]
//     [SHOTS=dir] node h5.ts
//
// First stage: waits with no file, accepts seq1, then seq2, and seq1 again changes nothing.
// STAGE=restart (once seq3 names the second chain): a wallet on the first chain leaves it as soon
// as it sees seq3, connects to the new chain only if its checks pass, says mainnet was restarted,
// and refuses seq1 and seq2 afterwards. Works before and after the server changes chain.
import { readFileSync } from "node:fs"
import { testBuild } from "./test-build.ts"
import { createAccount, openWallet } from "./wallet.ts"

const FILES = process.env.FILES ?? "https://testnet-rpc.siltnetwork.org/h5"
const HOST = "https://h5.invalid/rehearsal-genesis"
const file = async (seq: number) =>
  (await fetch(`${FILES}/seq${seq}/rehearsal-genesis.json`)).json()
const ext = testBuild(
  new URL("./.test-build-h5", import.meta.url).pathname,
  readFileSync(process.env.PEM as string),
  {
    format: "silt-rehearsal-genesis-v1",
    chain: "silt-v2-rehearsal-h5",
    name: "Silt v2 Rehearsal H5",
    height: 190_770,
    host: HOST,
    rpc: process.env.RPC,
  }
)
const { ctx, tab, url, shot, check, finish } = await openWallet("h5", process.env.SHOTS, ext)
let serving: number | undefined
await ctx.route("https://raw.githubusercontent.com/**", (r) => r.fulfill({ status: 404 }))
// The wallet fetches one address; which of the real files is there is this script's choice.
await ctx.route("https://h5.invalid/**", async (r) => {
  const headers = { "access-control-allow-origin": "*" }
  if (!serving) return r.fulfill({ status: 404, headers })
  const end = r.request().url().split(".").pop()
  const real = await fetch(`${FILES}/seq${serving}/rehearsal-genesis.${end}`)
  return r.fulfill({ headers, body: Buffer.from(await real.arrayBuffer()) })
})
const open = async (seq?: number) => {
  serving = seq
  await tab.goto(url("popup.html?embedded#/"))
  await tab.reload()
}
const sees = (id: string, text: RegExp, timeout = 45_000) =>
  tab
    .getByTestId(id)
    .filter({ hasText: text })
    .first()
    .waitFor({ timeout })
    .then(
      () => true,
      () => false
    )
type Kept = { genesis: string; sequence: number; unchecked?: unknown }
const kept = () =>
  tab.evaluate(async () => (await chrome.storage.local.get("siltMainnet")).siltMainnet as Kept)
const keeps = async (sequence: number) => {
  for (let i = 0; i < 40; i++) {
    const k = await kept()
    if (k?.sequence === sequence && !k.unchecked) return true
    await tab.waitForTimeout(500)
  }
  return false
}

await createAccount(tab, url)
const first = await file(1)
if (process.env.STAGE !== "restart") {
  await open()
  check("no signed file: it waits", await sees("mainnet-notice", /Waiting for Silt/))
  check("on the testnet", await sees("chain-status", /Silt testnet/))
  await shot(tab, "h5-waiting")
  await open(1)
  check("seq1: it moves to the rehearsal chain", await sees("chain-status", /Silt mainnet/))
  check(
    "and keeps its hash and sequence",
    (await keeps(1)) && (await kept()).genesis === first.genesis_hash
  )
  await shot(tab, "h5-seq1")
  await open(2)
  check("seq2: the sequence goes up", await keeps(2))
  check(
    "same chain, still connected",
    (await kept()).genesis === first.genesis_hash && (await sees("chain-status", /Silt mainnet/))
  )
  await shot(tab, "h5-seq2")
  await open(1)
  await tab.waitForTimeout(6000)
  check("seq1 again: refused, seq2 is kept", (await kept()).sequence === 2)
  check("and it stays connected", await sees("chain-status", /Silt mainnet/))
} else {
  const next = await file(3)
  check("seq3 names another chain", next.genesis_hash !== first.genesis_hash)
  await tab.evaluate(
    (genesis) =>
      chrome.storage.local.set({ siltMainnet: { genesis, sequence: 2, at: 1, noticed: true } }),
    first.genesis_hash
  )
  await open(3)
  await tab.waitForTimeout(6000)
  check("seq3: the old chain is dropped at once", (await kept()).genesis === next.genesis_hash)
  const moved = await sees("chain-status", /Silt mainnet/)
  if (moved) {
    check("its checks passed", await keeps(3))
    check("it says mainnet was restarted", await sees("mainnet-notice", /was restarted/))
  } else {
    check("not connected while the server is on the old chain", await sees("not-connected", /./))
    check("and the new chain still has to pass its checks", !!(await kept()).unchecked)
  }
  await shot(tab, moved ? "h5-restarted" : "h5-old-chain-refused")
  for (const old of [1, 2]) {
    await open(old)
    await tab.waitForTimeout(6000)
    check(`seq${old} afterwards: refused`, (await kept()).genesis === next.genesis_hash)
  }
}
const failed = await finish()
console.log(failed ? `\n${failed} FAILED` : "\nall H5 checks passed")
process.exit(failed ? 1 : 0)
