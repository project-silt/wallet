// SPDX-License-Identifier: GPL-3.0-or-later
// Whether two written addresses name the same account (W7 W443-1, 4.4.3): a 5… address, its
// 32-byte account id as 0x…, or a silt_ address are compared by the account they name. Anything
// that doesn't decode is compared as written.
import { u8aToHex } from "@polkadot/util"
import { decodeAddress } from "@polkadot/util-crypto"
import { decodeSiltAddress, descriptorAccountId } from "./siltAddress"

export function accountIdHex(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  const v = value.trim()
  try {
    if (/^0x[0-9a-fA-F]{64}$/.test(v)) return v.toLowerCase()
    if (v.startsWith("silt_")) return u8aToHex(descriptorAccountId(decodeSiltAddress(v)))
    const id = decodeAddress(v)
    return id.length === 32 ? u8aToHex(id) : undefined
  } catch {
    return undefined
  }
}

export const sameAccount = (a: unknown, b: unknown): boolean => {
  if (typeof a !== "string" || typeof b !== "string") return false
  if (a === b) return true
  const [x, y] = [accountIdHex(a), accountIdHex(b)]
  return !!x && x === y
}
