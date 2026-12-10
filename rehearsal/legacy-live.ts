// The wallet's own Silt v1 (legacy, profile 11) signer against a real Silt v2 node: the public
// v1 test account (seed 0x01..0x20, funded by every localnet dev spec) sends 1 SILT to //Alice.
// It also checks that a signature made with the pre-Dec-10 "bittensor/ms/v2/…" domains is refused.
//
//   BIN_VOL=silt-a13-bin-fast ./npos.sh && EP=ws://127.0.0.1:29981 node legacy-live.ts
import { ml_dsa65 } from "../apps/extension/node_modules/@noble/post-quantum/ml-dsa.js"
import {
  LEGACY_V2_CONTEXT,
  legacyAddress,
  legacyHeader,
  legacySignTransaction,
} from "../apps/extension/src/core/silt/legacy.ts"
import { alice, client } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { siltBalance } from "./lib/reads.ts"
import { assembleLegacyTx, prepareTx } from "./lib/tx.ts"

const seed = Uint8Array.from({ length: 32 }, (_, i) => i + 1)
const address = legacyAddress(seed)
const results: [string, boolean][] = []
const check = (name: string, ok: boolean, detail: unknown = "") => {
  results.push([name, ok])
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${String(detail)}`}`)
}
check(
  "v1 test account address",
  address === "5D6FeUcf4HZVV7oJq6FaGoHKwCjjWSPgvoDyu5fUtLXBugsH",
  address
)
const before = (await siltBalance(client, address)).free
check("the dev spec funds it", before > 0n, before)

// Old domains: built by hand, as wallet 4.0.0 (b0b7aa4) did. The chain must refuse it.
{
  const tx = await prepareTx(client, address, transferSilt(alice.ss58Address, 1_000_000_000n))
  const enc = (s: string) => new TextEncoder().encode(s)
  const { secretKey, publicKey } = ml_dsa65.keygen(seed)
  const header = legacyHeader(publicKey) // new commitment domain; the old one differs too
  const msg = new Uint8Array([...enc("bittensor/ms/v2/transaction"), ...header, ...tx.payload])
  const sig = ml_dsa65.sign(msg, secretKey, { context: LEGACY_V2_CONTEXT })
  const [xt, hash] = assembleLegacyTx(tx, new Uint8Array([...header, ...sig]))
  let refused = false
  try {
    const r = await client.submitAndWatch(xt, hash)
    refused = !r.ok
  } catch (_e) {
    refused = true
  }
  check("a signature over the old bittensor/ domain is refused", refused)
}

// The wallet's signer.
const tx = await prepareTx(client, address, transferSilt(alice.ss58Address, 1_000_000_000n))
const [xt, hash] = assembleLegacyTx(tx, legacySignTransaction(seed, tx.payload))
const r = await client.submitAndWatch(xt, hash)
check("legacy transfer lands in a block", r.ok, r.error)
const after = (await siltBalance(client, address)).free
check("1 SILT left the v1 account", before - after >= 1_000_000_000n, `${before} -> ${after}`)

client.close()
const failed = results.filter(([, ok]) => !ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
