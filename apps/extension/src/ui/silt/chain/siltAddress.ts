// SPDX-License-Identifier: GPL-3.0-or-later
// silt_ addresses for every Silt v2 account (Lee, Dec 11: option A). The format is the one
// bittensor-core already uses for rotating ML-DSA accounts (silt/npos
// sdk/bittensor-core/src/keys/receiving.rs): "silt_" + base64url, no padding, of the 66-byte
// descriptor followed by the first 8 bytes of blake2_256("silt/ms/v2/receiving" ‖ descriptor).
// 104 characters in all. It is a client-side encoding: the chain only ever sees the account
// it decodes to, account_id(descriptor), so fixed ML-DSA-65 and fixed Falcon accounts (the
// registration-free profiles) get one too. Silt v1 accounts have no descriptor and no silt_ form.
import { blake2b } from "@noble/hashes/blake2.js"

const PREFIX = "silt_"
const DESCRIPTOR_LEN = 66
const CHECKSUM_LEN = 8
const BODY_CHARS = 99 // base64url of 74 bytes, unpadded
const DOMAIN = new TextEncoder().encode("silt/ms/v2/receiving")

const MLDSA_ACCOUNT = new TextEncoder().encode("silt/ms/v2/account")
const FALCON_ACCOUNT = new TextEncoder().encode("silt/falcon/v1/account")
const FALCON = new Set([6, 7, 8, 9])

export const DESCRIPTOR_VERSION = 2
/** Account profiles a silt_ address may carry: ML-DSA-65 rotating/fixed, Falcon-512/1024. */
const ROTATING = new Set([4, 6, 8])
const FIXED = new Set([5, 7, 9])

function checksum(descriptor: Uint8Array): Uint8Array {
  const input = new Uint8Array(DOMAIN.length + descriptor.length)
  input.set(DOMAIN)
  input.set(descriptor, DOMAIN.length)
  return blake2b(input, { dkLen: 32 }).subarray(0, CHECKSUM_LEN)
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

function b64urlEncode(bytes: Uint8Array): string {
  let out = ""
  let i = 0
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2]
    out += B64[n >> 18] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63]
  }
  const rest = bytes.length - i
  if (rest === 1) {
    const n = bytes[i] << 16
    out += B64[n >> 18] + B64[(n >> 12) & 63]
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8)
    out += B64[n >> 18] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63]
  }
  return out
}

function b64urlDecode(text: string): Uint8Array | undefined {
  if (text.length % 4 === 1) return undefined
  const bytes: number[] = []
  let acc = 0
  let bits = 0
  for (const c of text) {
    const v = B64.indexOf(c)
    if (v < 0) return undefined
    acc = (acc << 6) | v
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((acc >> bits) & 0xff)
    }
  }
  const out = Uint8Array.from(bytes)
  // canonical only: re-encoding must give the same text (no stray low bits)
  return b64urlEncode(out) === text ? out : undefined
}

/**
 * The account a descriptor stands for: blake2_256(domain ‖ descriptor), the domain being
 * ML-DSA's or Falcon's (primitives/hashed mldsa.rs account_id).
 */
export function descriptorAccountId(d: Uint8Array): Uint8Array {
  const domain = FALCON.has(d[1]) ? FALCON_ACCOUNT : MLDSA_ACCOUNT
  const input = new Uint8Array(domain.length + d.length)
  input.set(domain)
  input.set(d, domain.length)
  return blake2b(input, { dkLen: 32 })
}

// ---- rejects_legacy_public_keys (primitives/hashed mldsa.rs) ----
// A registration-free account is valid only if no Ed25519 or Sr25519 key could sign for it:
// its 32-byte ID must decompress neither as an Edwards point (curve25519-dalek, ZIP-215
// permissive: a non-canonical y is reduced) nor as a Ristretto point (canonical only). Field
// arithmetic mod 2^255 - 19 with BigInt, as siltapp's portal/lib/address.mjs does.
const P = 2n ** 255n - 19n
const D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n
const SQRT_M1 = 19681161376707505956807079304988542015446066515923890162744021073123829784752n
const mod = (a: bigint) => {
  const r = a % P
  return r < 0n ? r + P : r
}
const pow = (b: bigint, e: bigint) => {
  let r = 1n
  let x = mod(b)
  let k = e
  while (k > 0n) {
    if (k & 1n) r = (r * x) % P
    x = (x * x) % P
    k >>= 1n
  }
  return r
}
const neg = (a: bigint) => mod(-a)
const isNeg = (a: bigint) => (mod(a) & 1n) === 1n
const abs = (a: bigint) => (isNeg(a) ? neg(a) : mod(a))
const le = (b: Uint8Array) => {
  let n = 0n
  for (let i = b.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(b[i])
  return n
}
/** dalek sqrt_ratio_i: whether u/v is square, and |sqrt(u/v)| (or |sqrt(i·u/v)|). */
function sqrtRatio(u0: bigint, v0: bigint) {
  const u = mod(u0)
  const v = mod(v0)
  const v3 = (((v * v) % P) * v) % P
  const v7 = (((v3 * v3) % P) * v) % P
  let r = (((u * v3) % P) * pow(u * v7, (P - 5n) / 8n)) % P
  const check = (((v * r) % P) * r) % P
  const correct = check === u
  const flipped = check === neg(u)
  const flippedI = check === (neg(u) * SQRT_M1) % P
  if (flipped || flippedI) r = (r * SQRT_M1) % P
  return { ok: correct || flipped, r: abs(r) }
}
export function edwardsDecompresses(bytes: Uint8Array) {
  const b = Uint8Array.from(bytes)
  b[31] &= 0x7f
  const y = mod(le(b))
  const yy = (y * y) % P
  return sqrtRatio(yy - 1n, D * yy + 1n).ok
}
export function ristrettoDecompresses(bytes: Uint8Array) {
  const s = le(bytes)
  if (s >= P || isNeg(s)) return false
  const ss = (s * s) % P
  const u1 = mod(1n - ss)
  const u2 = mod(1n + ss)
  const u2s = (u2 * u2) % P
  const v = mod(neg((((D * u1) % P) * u1) % P) - u2s)
  const { ok, r: I } = sqrtRatio(1n, v * u2s)
  const dx = (I * u2) % P
  const dy = (((I * dx) % P) * v) % P
  const x = abs(2n * s * dx)
  const y = (u1 * dy) % P
  const t = (x * y) % P
  return ok && !isNeg(t) && y !== 0n
}
/** True when no Ed25519 or Sr25519 key could sign for this 32-byte account. */
export const rejectsLegacyKeys = (account: Uint8Array) =>
  !edwardsDecompresses(account) && !ristrettoDecompresses(account)

/**
 * The stateless check for a fixed descriptor (5, 7, 9). An address carries only the descriptor
 * (version, profile, commitment); the header's generation, which must be 0, is checked by the
 * chain when the account signs. What an address can be checked for is that its account ID is
 * not also a classical key.
 */
export const isValidFixed = (d: Uint8Array) => rejectsLegacyKeys(descriptorAccountId(d))

/** Whether a 66-byte descriptor is one a silt_ address may carry (structure only). */
function hasAccountShape(d: Uint8Array): boolean {
  return (
    d.length === DESCRIPTOR_LEN &&
    d[0] === DESCRIPTOR_VERSION &&
    (ROTATING.has(d[1]) || FIXED.has(d[1])) &&
    d.subarray(2).some((b) => b !== 0)
  )
}

/**
 * Whether a 66-byte descriptor names a valid Silt v2 account that a silt_ address may carry:
 * version 2, an account profile, a non-zero commitment, and for the fixed profiles (5, 7, 9)
 * the stateless check (audit SA-M1), with no reliance on bittensor-core's own checks.
 */
export function isAccountDescriptor(d: Uint8Array): boolean {
  return hasAccountShape(d) && (!FIXED.has(d[1]) || isValidFixed(d))
}

/** The silt_ address of an account descriptor (rotating or fixed). */
export function encodeSiltAddress(descriptor: Uint8Array): string {
  if (!isAccountDescriptor(descriptor))
    throw new Error("Not a valid Silt account descriptor: it has no silt_ address.")
  const body = new Uint8Array(DESCRIPTOR_LEN + CHECKSUM_LEN)
  body.set(descriptor)
  body.set(checksum(descriptor), DESCRIPTOR_LEN)
  return PREFIX + b64urlEncode(body)
}

/** "typo": a mistyped or damaged address. "invalid": well-formed, but names no valid account. */
export class SiltAddressError extends Error {
  readonly code: "typo" | "invalid"
  constructor(code: "typo" | "invalid", message: string) {
    super(message)
    this.code = code
  }
}

/**
 * The descriptor inside a silt_ address. Throws on a wrong length, a non-canonical encoding,
 * a checksum mismatch or a descriptor that isn't a Silt v2 account profile.
 */
export function decodeSiltAddress(address: string): Uint8Array {
  if (!address.startsWith(PREFIX) || address.length !== PREFIX.length + BODY_CHARS)
    throw new SiltAddressError("typo", "A silt_ address is 104 characters long.")
  const body = b64urlDecode(address.slice(PREFIX.length))
  if (!body || body.length !== DESCRIPTOR_LEN + CHECKSUM_LEN)
    throw new SiltAddressError("typo", "This silt_ address isn't encoded correctly.")
  const descriptor = body.slice(0, DESCRIPTOR_LEN)
  const sum = checksum(descriptor)
  if (sum.some((b, i) => b !== body[DESCRIPTOR_LEN + i]))
    throw new SiltAddressError("typo", "This silt_ address's check digits don't match.")
  if (!hasAccountShape(descriptor))
    throw new SiltAddressError("typo", "This silt_ address doesn't name a Silt account.")
  if (!isAccountDescriptor(descriptor))
    throw new SiltAddressError("invalid", "This silt_ address doesn't name a valid Silt account.")
  return descriptor
}
