export const core = await import(
  `${process.env.SILT_CORE_NODE ?? new URL("./.core-node", import.meta.url).pathname}/bittensor_core_wasm.js`
)

import { SiltClient } from "./lib/client.ts"
import { assembleTx, prepareTx, type SiltCall } from "./lib/tx.ts"
export const { Keypair, CryptoType } = core as any
export const client = new SiltClient(process.env.EP ?? "ws://127.0.0.1:39944", core as any)

// A public node drops connections now and then: ask again. A transaction is never sent twice.
const once = client.call.bind(client)
client.call = async (method: string, params: unknown[] = []) => {
  for (let i = 0; ; i++) {
    try {
      return (await once(method, params)) as any
    } catch (e) {
      const lost = /Connection closed|Cannot reach/.test((e as Error).message)
      if (!lost || i === 9 || method.startsWith("author_submit")) throw e
      await new Promise((r) => setTimeout(r, 3_000))
    }
  }
}

// Silt v2 refuses sr25519, ed25519 and ecdsa signers from genesis (Custom(28)). The dev chains'
// sudo //Alice is a fixed ML-DSA-65 key whose public test seed is
// blake2_256("silt/dev-uri/v1" ‖ "//Alice") (silt/npos silt/localnet/PQ-SIGNING.md,
// node/src/chain_spec/dev_accounts.json). Dev only: anyone can recompute it.
const ALICE_SEED = "94712f2c732e47a066fde7840afd33cf016fe1c926d1273a930a7690170a73bf"
export const ALICE_ADDRESS = "5DG1LcPnLdeyj9gxZCjJ2jry97vFEXru152QffKfmRoTMJD2"
export const alice = Keypair.fromSeed(Buffer.from(ALICE_SEED, "hex"), CryptoType.MlDsa65Fixed)
if (alice.ss58Address !== ALICE_ADDRESS)
  throw new Error(`dev //Alice derived as ${alice.ss58Address}, expected ${ALICE_ADDRESS}`)

/**
 * Who pays the test wallet: //Alice on dev chains, or FUNDER_SEED (hex master seed of a fixed
 * ML-DSA-65 account) on a public test network, where the dev keys hold nothing.
 */
export const funder = process.env.FUNDER_SEED
  ? Keypair.fromSeed(
      Buffer.from(process.env.FUNDER_SEED.replace(/^0x/, ""), "hex"),
      CryptoType.MlDsa65Fixed
    )
  : alice

/** Sign as the wallet does (5,367-byte ML-DSA envelope, signature_version 8) and submit. */
export async function devSend(kp: any, call: SiltCall) {
  const tx = await prepareTx(client, kp.ss58Address, call)
  const [xt, h] = await assembleTx(client, tx, kp.signHashed(tx.payload))
  return client.submitAndWatch(xt, h)
}
