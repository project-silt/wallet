// The mainnet checks (chain/mainnet.ts) against live servers: what rpc.siltnetwork.org answers
// now, and the public testnet, which must never pass. Reads only.
//
//   node mainnet.ts [wss://…]
import { checkMainnet, V1_GENESIS } from "./lib/mainnet.ts"
import { fetchSignedGenesis } from "./lib/signedGenesis.ts"

const core = (await import(
  `${process.env.SILT_CORE_NODE ?? new URL("./.core-node", import.meta.url).pathname}/bittensor_core_wasm.js`
)) as never
const { SiltClient } = await import("./lib/client.ts")
const TESTNET = "wss://testnet-rpc.siltnetwork.org"
// What Lee has published, if anything. The testnet runs use a made-up file naming its own hash.
const published = await fetchSignedGenesis()
console.log(`signed file: ${published ? JSON.stringify(published) : "none yet"}`)
const named = {
  sequence: 1,
  genesis: "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534",
  v1Genesis: V1_GENESIS,
  v1Height: 400_000,
  v1Block: `0x${"00".repeat(32)}`,
  exportSha256: "00".repeat(32),
}
let failed = 0
const run = async (
  name: string,
  endpoint: string,
  signed: typeof named | undefined,
  want?: string,
  change?: Record<string, unknown>
) => {
  const client = new SiltClient(endpoint, core)
  const real = client.call.bind(client)
  if (change)
    client.call = (async (m: string, p: unknown[] = []) =>
      m in change ? change[m] : real(m, p)) as typeof client.call
  const r = await checkMainnet(client as never, { signed, notThese: [] }).catch((e) => ({
    state: "unreachable",
    reason: String(e.message ?? e),
  }))
  client.close()
  const got = JSON.stringify(r)
  const ok = !want || got.includes(want)
  if (!ok) failed++
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${got}`)
}
await run("mainnet's address today", process.argv[2] ?? "wss://rpc.siltnetwork.org", published)
await run("the testnet", TESTNET, named, "its name is Silt Testnet")
// With the name faked, the record still gives it away.
await run(
  "the testnet calling itself Silt",
  TESTNET,
  named,
  "doesn't continue the earlier Silt chain",
  {
    system_chain: "Silt",
  }
)
process.exit(failed ? 1 : 0)
