// SPDX-License-Identifier: GPL-3.0-or-later
// Silt v1 ("legacy") ML-DSA-65 accounts, ported from Silt Wallet 3.7.x.
//
// A v1 account is a 32-byte FIPS 204 ML-DSA-65 seed. Its 32-byte account ID is
// SHA-384("silt-ml-dsa-65-account-v9\0" || public key)[0..32], shown as an SS58 prefix-42
// address. The v2 genesis keeps every v1 account ID, so the address and balance stay the same.
//
// On v2, a migrated v1 account signs with ML-DSA profile 11 (silt/V2-MIGRATION.md section 6).
// Its signer address is a 2,058-byte header (account, version 2, algorithm 11, generation 0, the
// full public key and its commitment) followed by an ML-DSA-65 signature, under the FIPS 204
// context "silt-v2/legacy-mldsa65/v1", over "bittensor/ms/v2/transaction" || header || the full
// (call, extensions, implicit) payload. The extrinsic carries it as Address::Raw with a constant
// Ed25519 carrier signature. Only accounts the v2 genesis carried over may sign this way.

import { sha384 } from "@noble/hashes/sha2.js"
import { shake256 } from "@noble/hashes/sha3.js"
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js"
import { encodeAddress } from "@polkadot/util-crypto"

const ACCOUNT_DOMAIN = new TextEncoder().encode("silt-ml-dsa-65-account-v9\0")
export const LEGACY_V2_CONTEXT = new TextEncoder().encode("silt-v2/legacy-mldsa65/v1")

export const legacyPublicKey = (seed: Uint8Array): Uint8Array => {
  if (seed.length !== 32) throw new Error("A Silt v1 key is a 32-byte seed")
  return ml_dsa65.keygen(seed).publicKey
}

export const legacyAccountId = (publicKey: Uint8Array): Uint8Array => {
  const input = new Uint8Array(ACCOUNT_DOMAIN.length + publicKey.length)
  input.set(ACCOUNT_DOMAIN)
  input.set(publicKey, ACCOUNT_DOMAIN.length)
  return sha384(input).subarray(0, 32)
}

export const legacyAddress = (seed: Uint8Array): string =>
  encodeAddress(legacyAccountId(legacyPublicKey(seed)), 42)

const enc = (text: string) => new TextEncoder().encode(text)
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

export const LEGACY_VERSION = 2
export const LEGACY_ALGORITHM = 11
const KEY_DOMAIN = enc("bittensor/ms/v2/key")
// The commitment reuses the native profile's key hash, whose [version, algorithm] bytes are the
// constant [2, 4] whatever the signing profile.
const COMMITMENT_TAG = new Uint8Array([2, 4])
const TRANSACTION_DOMAIN = enc("bittensor/ms/v2/transaction")
export const LEGACY_SIGNATURE_LEN = 3309
export const LEGACY_HEADER_LEN = 32 + 1 + 1 + 8 + 1952 + 64
export const LEGACY_SIGNER_ADDRESS_LEN = LEGACY_HEADER_LEN + LEGACY_SIGNATURE_LEN

export const legacyCommitment = (publicKey: Uint8Array): Uint8Array =>
  shake256(concat(KEY_DOMAIN, COMMITMENT_TAG, publicKey), { dkLen: 64 })

/** account || version || algorithm || generation (u64 LE, 0) || public key || commitment */
export const legacyHeader = (publicKey: Uint8Array): Uint8Array =>
  concat(
    legacyAccountId(publicKey),
    new Uint8Array([LEGACY_VERSION, LEGACY_ALGORITHM]),
    new Uint8Array(8),
    publicKey,
    legacyCommitment(publicKey)
  )

/**
 * Sign a v2 transaction payload (call || extensions || implicit, never hashed) with a legacy
 * key. Returns the 5,367-byte signer address that goes into the extrinsic as Address::Raw.
 * `deterministic` is for test vectors only; the wallet signs hedged (FIPS 204 default).
 */
export const legacySignTransaction = (
  seed: Uint8Array,
  payload: Uint8Array,
  deterministic = false
): Uint8Array => {
  const { secretKey, publicKey } = ml_dsa65.keygen(seed)
  try {
    const header = legacyHeader(publicKey)
    const signature = ml_dsa65.sign(concat(TRANSACTION_DOMAIN, header, payload), secretKey, {
      context: LEGACY_V2_CONTEXT,
      ...(deterministic ? { extraEntropy: false } : {}),
    })
    if (signature.length !== LEGACY_SIGNATURE_LEN) throw new Error("Unexpected ML-DSA-65 signature")
    return concat(header, signature)
  } finally {
    secretKey.fill(0)
  }
}

// ---- v1 encrypted backup file (Silt Wallet 3.x, {type:"silt-wallet", version:1}) -----------

const ITERATIONS = 600_000

const decode64 = (value: unknown, size: number) => {
  if (typeof value !== "string") throw new Error("Invalid wallet backup.")
  const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
  if (bytes.length !== size) throw new Error("Invalid wallet backup.")
  return bytes
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")

async function backupKey(password: string, salt: Uint8Array) {
  if (typeof password !== "string" || password.length < 12)
    throw new Error("Use a backup password of at least 12 characters.")
  const input = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  )
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITERATIONS },
    input,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  )
}

const cipherParams = (iv: Uint8Array, account: string, address: string): AesGcmParams => ({
  name: "AES-GCM",
  iv: iv as BufferSource,
  tagLength: 128,
  additionalData: new TextEncoder().encode(
    JSON.stringify(["silt-wallet", 1, "ML-DSA-65", account, address])
  ),
})

export type LegacyBackup = {
  type: "silt-wallet"
  version: 1
  account: string
  address: string
  kdf: { name: "PBKDF2-SHA256"; iterations: number; salt: string }
  cipher: { name: "AES-256-GCM"; iv: string; data: string }
}

/** Decrypt a Silt Wallet 3.x ML-DSA-65 backup file. Returns the 32-byte seed. */
export async function openLegacyBackup(vault: Record<string, unknown>, password: string) {
  if (vault?.type === "silt-wallet" && vault.version === 2)
    throw new Error("This backup holds a historical sr25519 key, which Silt v2 cannot use.")
  const v = vault as Partial<LegacyBackup>
  if (
    v?.type !== "silt-wallet" ||
    v.version !== 1 ||
    v.kdf?.name !== "PBKDF2-SHA256" ||
    v.kdf.iterations !== ITERATIONS ||
    v.cipher?.name !== "AES-256-GCM" ||
    typeof v.account !== "string" ||
    typeof v.address !== "string"
  )
    throw new Error("Select a Silt Wallet 3.x backup file.")
  const salt = decode64(v.kdf.salt, 16)
  const iv = decode64(v.cipher.iv, 12)
  const data = decode64(v.cipher.data, 48)
  let seed: Uint8Array
  try {
    seed = new Uint8Array(
      await crypto.subtle.decrypt(
        cipherParams(iv, v.account, v.address),
        await backupKey(password, salt),
        data as BufferSource
      )
    )
  } catch {
    throw new Error("Incorrect password or damaged wallet backup.")
  }
  const id = legacyAccountId(legacyPublicKey(seed))
  if (hex(id) !== v.account || encodeAddress(id, 42) !== v.address) {
    seed.fill(0)
    throw new Error("The backup's address does not match its key.")
  }
  return seed
}

/** Write a Silt Wallet 3.x-compatible backup, so the key also opens in v1 tools. */
export async function sealLegacyBackup(seed: Uint8Array, password: string): Promise<LegacyBackup> {
  const id = legacyAccountId(legacyPublicKey(seed))
  const account = hex(id)
  const address = encodeAddress(id, 42)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new Uint8Array(
    await crypto.subtle.encrypt(
      cipherParams(iv, account, address),
      await backupKey(password, salt),
      seed as BufferSource
    )
  )
  return {
    type: "silt-wallet",
    version: 1,
    account,
    address,
    kdf: { name: "PBKDF2-SHA256", iterations: ITERATIONS, salt: b64(salt) },
    cipher: { name: "AES-256-GCM", iv: b64(iv), data: b64(data) },
  }
}
