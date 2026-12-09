// SPDX-License-Identifier: GPL-3.0-or-later
// Legacy (Silt v1) signing on Silt v2. Vectors come from siltcli v2 (sdk/python/silt/legacy.py,
// dilithium-py, deterministic), whose transactions the v2 runtime accepted end to end, so a
// mismatch here means the wallet would produce extrinsics the chain refuses.
import { sha256 } from "@noble/hashes/sha2.js"
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js"
import { describe, expect, test } from "vitest"

import { assembleLegacyTx, compact, type PreparedTx } from "../../ui/silt/chain/tx"
import {
  LEGACY_HEADER_LEN,
  LEGACY_SIGNER_ADDRESS_LEN,
  LEGACY_V2_CONTEXT,
  legacyAccountId,
  legacyHeader,
  legacyPublicKey,
  legacySignTransaction,
} from "./legacy"

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
const seed = Uint8Array.from({ length: 32 }, (_, i) => i + 1)
const payload = Uint8Array.from({ length: 200 }, (_, i) => i)

describe("legacy signer (profile 11)", () => {
  test("account id of the v1 vector seed", () => {
    expect(hex(legacyAccountId(legacyPublicKey(seed)))).toBe(
      "2d6a7e2b78318f8d66b0112518e2802830b1d38629c288c43023e02ecc4a2c2c"
    )
  })

  test("header and deterministic signer address match siltcli v2", () => {
    const header = legacyHeader(legacyPublicKey(seed))
    expect(header.length).toBe(LEGACY_HEADER_LEN)
    expect(hex(sha256(header))).toBe(
      "c77dada2b7909340170927cddc066e7246eb896d5c73d23acd963aaa2b7911de"
    )
    const signer = legacySignTransaction(seed, payload, true)
    expect(signer.length).toBe(LEGACY_SIGNER_ADDRESS_LEN)
    expect(hex(sha256(signer))).toBe(
      "abb01958dab35c1c913822293f3df44fe0877ba184de390b25ceb848386715a7"
    )
  })

  test("hedged signature verifies under the transaction domain and context only", () => {
    const publicKey = legacyPublicKey(seed)
    const signer = legacySignTransaction(seed, payload)
    const header = signer.subarray(0, LEGACY_HEADER_LEN)
    const signature = signer.subarray(LEGACY_HEADER_LEN)
    const message = new Uint8Array([
      ...new TextEncoder().encode("bittensor/ms/v2/transaction"),
      ...header,
      ...payload,
    ])
    expect(ml_dsa65.verify(signature, message, publicKey, { context: LEGACY_V2_CONTEXT })).toBe(
      true
    )
    // The raw payload alone (wallet 4.0-draft's old format) must not verify.
    expect(ml_dsa65.verify(signature, payload, publicKey, { context: LEGACY_V2_CONTEXT })).toBe(
      false
    )
    expect(ml_dsa65.verify(signature, message, publicKey)).toBe(false)
  })

  test("extrinsic layout matches siltcli v2 encode_extrinsic", () => {
    const signer = legacySignTransaction(seed, payload, true)
    const tx = {
      extra: Uint8Array.from([0x00, 0x04, 0x00, 0x00]),
      call: Uint8Array.from([0x05, 0x00]),
    } as unknown as PreparedTx
    const [xt, hash] = assembleLegacyTx(tx, signer)
    expect(xt.length).toBe(5444)
    expect(hex(sha256(xt))).toBe("8f7dc87cfc372de6e38097464d8d2dc2efbdc43b4ddb99e9c5f5725c184115a6")
    expect(hex(hash)).toBe("6cc6a328f640cb57dd321bc124a2560220aac5dff4db65531b1eb5bc9b2be5e6")
  })

  test("compact encoding", () => {
    expect(hex(compact(5367))).toBe("dd53")
    expect(hex(compact(1))).toBe("04")
    expect(hex(compact(5441))).toBe("0555")
  })
})
