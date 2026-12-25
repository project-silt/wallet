// SPDX-License-Identifier: GPL-3.0-or-later
// Legacy (Silt v1) signing on Silt v2. The account id is the v1 vector (primitives/hashed
// mldsa_tests.rs). The header and signer vectors use the Dec 10 "silt/ms/v2/…" domains
// (silt/npos c6d320ec6) and were pinned after rehearsal/legacy-live.ts spent from this seed's
// account on a silt-npos-single chain built from c2beebd9d, so a mismatch here means the wallet
// would produce extrinsics the chain refuses.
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

  test("header and deterministic signer address match the chain-accepted vectors", () => {
    const header = legacyHeader(legacyPublicKey(seed))
    expect(header.length).toBe(LEGACY_HEADER_LEN)
    expect(hex(sha256(header))).toBe(
      "e2a75e6590af0b8f64f178983cebbcf430a8315dcc03cd8930a662e6bbb4058b"
    )
    const signer = legacySignTransaction(seed, payload, true)
    expect(signer.length).toBe(LEGACY_SIGNER_ADDRESS_LEN)
    expect(hex(sha256(signer))).toBe(
      "cee635a3d8476474ca309a3834c435e30b7b10adeb203af5a3cea66a5ea9ba0b"
    )
  })

  test("hedged signature verifies under the transaction domain and context only", () => {
    const publicKey = legacyPublicKey(seed)
    const signer = legacySignTransaction(seed, payload)
    const header = signer.subarray(0, LEGACY_HEADER_LEN)
    const signature = signer.subarray(LEGACY_HEADER_LEN)
    const message = new Uint8Array([
      ...new TextEncoder().encode("silt/ms/v2/transaction"),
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

  test("extrinsic layout matches the chain-accepted vector", () => {
    const signer = legacySignTransaction(seed, payload, true)
    const tx = {
      extra: Uint8Array.from([0x00, 0x04, 0x00, 0x00]),
      call: Uint8Array.from([0x05, 0x00]),
    } as unknown as PreparedTx
    const [xt, hash] = assembleLegacyTx(tx, signer)
    expect(xt.length).toBe(5444)
    expect(hex(sha256(xt))).toBe("3c0046bb4099e5e6169b3ad062253a7364031f7e16e69d5345ae8bc2b7610cfe")
    expect(hex(hash)).toBe("a0bc7c5bca1afab759b9a31ef22ba6e936e06f10cff1cd237771c68bb02b116e")
  })

  test("compact encoding", () => {
    expect(hex(compact(5367))).toBe("dd53")
    expect(hex(compact(1))).toBe("04")
    expect(hex(compact(5441))).toBe("0555")
  })
})
