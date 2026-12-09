const core = await import(
  `${process.env.SILT_CORE_NODE ?? new URL("./.core-node", import.meta.url).pathname}/bittensor_core_wasm.js`
)

import { SiltClient, toHex } from "./lib/client.ts"
import { assembleTx, prepareTx, SIGNATURE_VERSION_SR25519 } from "./lib/tx.ts"

const { Keypair, CryptoType } = core as any
const c = new SiltClient(process.env.EP ?? "ws://127.0.0.1:39944", core as any)
const rt = await c.runtime()
const alice = Keypair.fromUri("//Alice", CryptoType.Sr25519)
const inner = rt.composeCall("AdminUtils", "sudo_set_hashed_accounts_enabled", { enabled: true })
const decoded = rt.decodeCall(inner)
let call
for (const v of [decoded, toHex(inner), inner]) {
  try {
    rt.composeCall("Sudo", "sudo", { call: v })
    call = v
    break
  } catch (_e) {}
}
const tx = await prepareTx(c, alice.ss58Address, { pallet: "Sudo", name: "sudo", params: { call } })
const [xt, h] = await assembleTx(c, tx, alice.sign(tx.payload), SIGNATURE_VERSION_SR25519)
const _r = await c.submitAndWatch(xt, h)
c.close()
