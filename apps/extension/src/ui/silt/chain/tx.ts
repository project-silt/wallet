// SPDX-License-Identifier: GPL-3.0-or-later
// Build, fee-check and sign Silt v2 transactions. Signing itself happens in the background
// (the key never reaches the page); the page only builds the exact bytes to sign.
import { blake2b } from "@noble/hashes/blake2.js"
import { concatBytes, fromHex, type SiltClient, toHex } from "./client"

export type SiltCall = { pallet: string; name: string; params: Record<string, unknown> }

/** ML-DSA-65 registration-free profile, bittensor-core signature_version 8. */
export const SIGNATURE_VERSION_MLDSA65_FIXED = 8

export type PreparedTx = {
  call: Uint8Array
  callHex: `0x${string}`
  payload: Uint8Array
  /** SCALE transaction extensions (era, nonce, tip, metadata mode): the payload's middle part */
  extra: Uint8Array
  era: { period: number; current: number }
  nonce: number
  /** fee estimate in grains of SILT (9 decimals) */
  fee: bigint
  signer: string
  /** the chain this is for: the genesis hash inside `payload` */
  genesis: string
  /** the runtime spec inside `payload` (CheckSpecVersion) */
  specVersion: number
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
  const [nonce, best, genesis, metadataHash] = await Promise.all([
    client.nonce(signer),
    client.bestNumber(),
    client.genesisHash(),
    client.metadataHash(),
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
    // CheckMetadataHash mode 1, always: no fallback to mode 0, which a lying node could ask for.
    metadataHash
  ) as [Uint8Array, Uint8Array]
  const payload = concatBytes(call, extra, additional)
  const fee = await estimateFee(client, call)
  return {
    call,
    callHex: toHex(call),
    payload,
    extra,
    era,
    nonce,
    fee,
    signer,
    genesis,
    specVersion: rt.specVersion,
  }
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
    true
  ) as [Uint8Array, Uint8Array]
}

/** SCALE compact integer. */
export function compact(n: number): Uint8Array {
  if (n < 1 << 6) return new Uint8Array([n << 2])
  if (n < 1 << 14) return new Uint8Array([((n << 2) | 1) & 0xff, n >> 6])
  if (n < 1 << 30) {
    const v = (n << 2) | 2
    return new Uint8Array([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff])
  }
  throw new Error("compact length too large")
}

/** MultiAddress::Raw, the address variant that carries a legacy signer address. */
const MULTIADDRESS_RAW = 2
/** The MultiSignature next to a raw ML-DSA signer address: Ed25519, 64 bytes of 0x4d. */
const CARRIER_SIGNATURE = concatBytes(new Uint8Array([0]), new Uint8Array(64).fill(0x4d))
const LEGACY_SIGNER_ADDRESS_LEN = 5367

/**
 * A signed v4 extrinsic for a migrated Silt v1 account (silt/V2-MIGRATION.md section 6):
 * Address::Raw(signer address), the Ed25519 carrier signature, the extensions, then the call.
 * Returns [extrinsic, blake2-256 hash].
 */
export function assembleLegacyTx(
  tx: PreparedTx,
  signerAddress: Uint8Array
): [Uint8Array, Uint8Array] {
  if (signerAddress.length !== LEGACY_SIGNER_ADDRESS_LEN)
    throw new Error("A legacy signer address is 5,367 bytes")
  const body = concatBytes(
    new Uint8Array([0x84, MULTIADDRESS_RAW]),
    compact(LEGACY_SIGNER_ADDRESS_LEN),
    signerAddress,
    CARRIER_SIGNATURE,
    tx.extra,
    tx.call
  )
  const xt = concatBytes(compact(body.length), body)
  return [xt, blake2b(xt, { dkLen: 32 })]
}

/** Check that the account can pay: fees are paid in SILT only (DESIGN.md). */
export function feeShortfall(freeSilt: bigint, fee: bigint, spendSilt = 0n): bigint {
  const need = fee + spendSilt
  return freeSilt >= need ? 0n : need - freeSilt
}
