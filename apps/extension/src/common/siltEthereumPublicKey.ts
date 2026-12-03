// SPDX-License-Identifier: GPL-3.0-or-later
import { arrayify, type BytesLike, type SignatureLike, splitSignature } from "@ethersproject/bytes"
import { SigningKey } from "ethers/crypto"

// Keep the v5 transaction parser's byte and signature formats at its boundary.
// Both public-key operations use the maintained ethers v6 implementation.
export function computePublicKey(key: BytesLike, compressed = false) {
  return SigningKey.computePublicKey(arrayify(key), compressed)
}

export function recoverPublicKey(digest: BytesLike, signature: SignatureLike) {
  const { r, s, v } = splitSignature(signature)
  return SigningKey.recoverPublicKey(arrayify(digest), { r, s, v })
}
