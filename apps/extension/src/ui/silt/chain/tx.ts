// SPDX-License-Identifier: GPL-3.0-or-later
// Build, fee-check and sign Silt v2 transactions. Signing itself happens in the background
// (the key never reaches the page); the page only builds the exact bytes to sign.
import { concatBytes, fromHex, type SiltClient, toHex } from "./client"

export type SiltCall = { pallet: string; name: string; params: Record<string, unknown> }

/** ML-DSA-65 registration-free profile, bittensor-core signature_version 8. */
export const SIGNATURE_VERSION_MLDSA65_FIXED = 8
/** sr25519, used only by dev-chain fixtures (//Alice). */
export const SIGNATURE_VERSION_SR25519 = 1

export type PreparedTx = {
  call: Uint8Array
  callHex: `0x${string}`
  payload: Uint8Array
  era: { period: number; current: number }
  nonce: number
  /** fee estimate in grains of SILT (9 decimals) */
  fee: bigint
  signer: string
}

const MORTAL_PERIOD = 64

/**
 * Prepare a transaction: compose the call, read the nonce and the mortal-era birth block,
 * estimate the SILT fee, and produce the full signing payload (never blake2-shortened:
 * the runtime verifies ML-DSA over the whole payload).
 */
export async function prepareTx(
  client: SiltClient,
  signer: string,
  c: SiltCall
): Promise<PreparedTx> {
  const rt = await client.runtime()
  const call = rt.composeCall(c.pallet, c.name, c.params)
  const [nonce, best, genesis] = await Promise.all([
    client.nonce(signer),
    client.bestNumber(),
    client.genesisHash(),
  ])
  const era = { period: MORTAL_PERIOD, current: best }
  const birth = client.core.eraBirth(MORTAL_PERIOD, best)
  const birthHash = await client.call<string>("chain_getBlockHash", [birth])
  const [extra, additional] = rt.signaturePayloadParts(
    era,
    nonce,
    0,
    null,
    fromHex(genesis),
    fromHex(birthHash),
    undefined
  ) as [Uint8Array, Uint8Array]
  const payload = concatBytes(call, extra, additional)
  const fee = await estimateFee(client, call)
  return { call, callHex: toHex(call), payload, era, nonce, fee, signer }
}

/**
 * Weight-fee allowance for verifying one ML-DSA-65 authorization, in grains. The runtime
 * charges it through a transaction extension, which `query_call_info` does not include, and the
 * node cannot price a signed ML-DSA extrinsic directly (`query_info` traps on spec 500).
 * Measured on spec 500: 252,831 grains; rounded up for headroom.
 */
export const MLDSA_VERIFY_FEE_ALLOWANCE = 300_000n
/** Size of an ML-DSA-65 envelope plus extrinsic framing, in bytes. */
const SIGNED_OVERHEAD = 5_400

/** Fee estimate for a call, in grains of SILT. The actual fee is read from the block after. */
export async function estimateFee(client: SiltClient, call: Uint8Array): Promise<bigint> {
  const info = await client.runtimeApi<{ partial_fee: unknown }>(
    "TransactionPaymentCallApi",
    "query_call_info",
    [call, call.length + SIGNED_OVERHEAD]
  )
  return BigInt(String(info.partial_fee ?? 0)) + MLDSA_VERIFY_FEE_ALLOWANCE
}

/** Put the background's signature into a signed extrinsic. Returns [extrinsic, hash]. */
export async function assembleTx(
  client: SiltClient,
  tx: PreparedTx,
  signature: Uint8Array,
  signatureVersion = SIGNATURE_VERSION_MLDSA65_FIXED
): Promise<[Uint8Array, Uint8Array]> {
  const rt = await client.runtime()
  const accountId = client.core.ss58Decode(tx.signer)
  return rt.encodeSignedExtrinsic(
    tx.call,
    accountId,
    signature,
    signatureVersion,
    tx.era,
    tx.nonce,
    0,
    null,
    false
  ) as [Uint8Array, Uint8Array]
}

/** Check that the account can pay: fees are paid in SILT only (DESIGN.md). */
export function feeShortfall(freeSilt: bigint, fee: bigint, spendSilt = 0n): bigint {
  const need = fee + spendSilt
  return freeSilt >= need ? 0n : need - freeSilt
}
