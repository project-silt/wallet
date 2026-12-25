// SPDX-License-Identifier: GPL-3.0-or-later
// Silt Wallet crypto helpers. Adapted from Talisman's @talismn/crypto v3.7.1 (GPL-3.0-or-later):
// only the BIP-39 phrase, PBKDF2, hashing and SS58 helpers that Silt uses remain. Ethereum,
// Solana, Bitcoin and sr25519/ed25519/ecdsa derivation were removed.
import { blake2b } from "@noble/hashes/blake2.js"
import { blake3 as blake3Hasher } from "@noble/hashes/blake3.js"
import { base58 } from "@scure/base"
import {
  entropyToMnemonic as entropyToMnemonicBip39,
  generateMnemonic as generateMnemonicBip39,
  mnemonicToEntropy as mnemonicToEntropyBip39,
  validateMnemonic,
} from "@scure/bip39"
import { wordlist } from "@scure/bip39/wordlists/english.js"

export { base58, base64, hex, utf8 } from "@scure/base"

export const blake3 = blake3Hasher
export const blake2b256 = (msg: Uint8Array) => blake2b(msg, { dkLen: 32 })

/** One-way hash as 44 base58 characters. */
export const getSafeHash = (bytes: Uint8Array) => base58.encode(blake3Hasher(bytes))

export const mnemonicToEntropy = (mnemonic: string) => mnemonicToEntropyBip39(mnemonic, wordlist)
export const entropyToMnemonic = (entropy: Uint8Array) => entropyToMnemonicBip39(entropy, wordlist)
export const isValidMnemonic = (mnemonic: string) => validateMnemonic(mnemonic, wordlist)
/** Silt ML-DSA-65 accounts use 24 words (256 bits). */
export const generateMnemonic = () => generateMnemonicBip39(wordlist, 256)

export const pbkdf2 = async (
  hash: "SHA-256" | "SHA-512",
  entropy: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  outputLenBytes: number
) => {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    entropy as Uint8Array<ArrayBuffer>,
    "PBKDF2",
    false,
    ["deriveBits"]
  )
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as Uint8Array<ArrayBuffer>, iterations, hash },
    keyMaterial,
    outputLenBytes * 8
  )
  return new Uint8Array(bits)
}

const SS58_PREFIX = new TextEncoder().encode("SS58PRE")

/** The 32-byte account ID inside an SS58 address (any network prefix), checksum verified. */
export const decodeSs58 = (address: string): Uint8Array => {
  const bytes = base58.decode(address)
  const prefixLength = bytes[0] & 0b0100_0000 ? 2 : 1
  if (bytes.length !== prefixLength + 32 + 2) throw new Error(`Not a Silt address: ${address}`)
  const body = bytes.subarray(0, prefixLength + 32)
  const check = blake2b(new Uint8Array([...SS58_PREFIX, ...body]), { dkLen: 64 })
  if (check[0] !== bytes[prefixLength + 32] || check[1] !== bytes[prefixLength + 33])
    throw new Error(`Bad address checksum: ${address}`)
  return bytes.slice(prefixLength, prefixLength + 32)
}

/** Encode a 32-byte account ID as an SS58 address (Silt uses network prefix 42). */
export const encodeSs58 = (accountId: Uint8Array, prefix = 42): string => {
  if (accountId.length !== 32 || prefix < 0 || prefix > 63)
    throw new Error("Expected a 32-byte account ID")
  const body = new Uint8Array([prefix, ...accountId])
  const check = blake2b(new Uint8Array([...SS58_PREFIX, ...body]), { dkLen: 64 })
  return base58.encode(new Uint8Array([...body, check[0], check[1]]))
}

/** Canonical form of an address: SS58 with prefix 42, so the same account always compares equal. */
export const normalizeAddress = (address: string) => encodeSs58(decodeSs58(address))

export const isAddressEqual = (a: string, b: string) => {
  try {
    return normalizeAddress(a) === normalizeAddress(b)
  } catch {
    return false
  }
}

export const isSs58Address = (address: string): boolean => {
  try {
    decodeSs58(address)
    return true
  } catch {
    return false
  }
}

/** Names Talisman's interface uses for the helpers above. Silt has one address format. */
export const isAddressValid = isSs58Address
export const encodeAddressSs58 = (address: string | Uint8Array, prefix = 42) =>
  encodeSs58(typeof address === "string" ? decodeSs58(address) : address, prefix)
export const encodeAnyAddress = (address: string, options?: { ss58Format?: number }) =>
  encodeAddressSs58(address, options?.ss58Format)
export type AccountPlatform = "polkadot"
/** Throws when the text isn't a valid address, as Talisman's does. */
export const getAccountPlatformFromAddress = (address: string): AccountPlatform => {
  decodeSs58(address)
  return "polkadot"
}
export const detectAddressEncoding = (address: string): "ss58" => {
  decodeSs58(address)
  return "ss58"
}
