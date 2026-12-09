// SPDX-License-Identifier: GPL-3.0-or-later
// Silt v1 ("legacy") ML-DSA-65 accounts, ported from Silt Wallet 3.7.x.
//
// A v1 account is a 32-byte FIPS 204 ML-DSA-65 seed. Its 32-byte account ID is
// SHA-384("silt-ml-dsa-65-account-v9\0" || public key)[0..32], shown as an SS58 prefix-42
// address. The v2 genesis keeps every v1 account ID, so the address and balance stay the same.
//
// On v2, a legacy account signs the v2 signing payload under the context
// "silt-v2/legacy-mldsa65/v1" and carries its full public key so the runtime can check the
// ID (silt/V2-MIGRATION.md section 6). The v2 runtime accepts this once its legacy signer lands.

import { sha384 } from "@noble/hashes/sha2.js"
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

/** Sign a v2 payload with a legacy key. Returns the signature and the public key it needs. */
export const legacySign = (seed: Uint8Array, payload: Uint8Array) => {
  const { secretKey, publicKey } = ml_dsa65.keygen(seed)
  try {
    const signature = ml_dsa65.sign(payload, secretKey, { context: LEGACY_V2_CONTEXT })
    return { signature, publicKey }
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
