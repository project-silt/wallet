const core = await import(
  `${process.env.SILT_CORE_NODE ?? new URL("./.core-node", import.meta.url).pathname}/bittensor_core_wasm.js`
)

import { SiltClient } from "./lib/client.ts"
import { assembleTx, prepareTx, SIGNATURE_VERSION_SR25519, type SiltCall } from "./lib/tx.ts"
export const { Keypair, CryptoType } = core as any
export const client = new SiltClient(process.env.EP ?? "ws://127.0.0.1:39944", core as any)
export const alice = Keypair.fromUri("//Alice", CryptoType.Sr25519)
export async function devSend(kp: any, call: SiltCall) {
  const tx = await prepareTx(client, kp.ss58Address, call)
  const [xt, h] = await assembleTx(client, tx, kp.sign(tx.payload), SIGNATURE_VERSION_SR25519)
  const r = await client.submitAndWatch(xt, h)

  return r
}
