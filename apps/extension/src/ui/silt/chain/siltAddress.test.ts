// SPDX-License-Identifier: GPL-3.0-or-later
// silt_ addresses for every v2 account, checked against bittensor-core's encoder (the reference
// for rotating accounts) and against the account each descriptor names.

import { blake2b } from "@noble/hashes/blake2.js"
import { cryptoWaitReady, ed25519PairFromSeed, sr25519PairFromSeed } from "@polkadot/util-crypto"
import { describe, expect, test } from "vitest"
import { nodeCore } from "./fixtures/runtime"
import { type AddressError, classifyInput } from "./recipients"
import {
  decodeSiltAddress,
  descriptorAccountId,
  encodeSiltAddress,
  isAccountDescriptor,
  isValidFixed,
  rejectsLegacyKeys,
  type SiltAddressError,
} from "./siltAddress"

// biome-ignore lint/suspicious/noExplicitAny: the wasm bindings' Node build is untyped here
const core = nodeCore() as any
const seed = (n: number) => new Uint8Array(32).map((_, i) => (n * 31 + i * 7) & 0xff)
const SDK_VECTOR =
  "silt_AgQHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHR47Q4qOeF2M"

describe("silt_ addresses", () => {
  test("rotating accounts: byte for byte what bittensor-core encodes", () => {
    for (let n = 0; n < 8; n++) {
      const kp = core.Keypair.fromSeed(seed(n), core.CryptoType.MlDsa65)
      const reference = kp.hashedReceivingAddress()
      expect(reference).toMatch(/^silt_/)
      expect(encodeSiltAddress(kp.hashedDescriptor)).toBe(reference)
      expect([...decodeSiltAddress(reference)]).toEqual([...kp.hashedDescriptor])
      kp.free()
    }
    expect(encodeSiltAddress(decodeSiltAddress(SDK_VECTOR))).toBe(SDK_VECTOR)
  })

  test("fixed ML-DSA-65 accounts (Silt Wallet 4) get one, and it names their account", () => {
    for (let n = 0; n < 8; n++) {
      const kp = core.Keypair.fromSeed(seed(n), core.CryptoType.MlDsa65Fixed)
      const d = kp.hashedDescriptor as Uint8Array
      expect(d[1]).toBe(5)
      const a = encodeSiltAddress(d)
      expect(a).toHaveLength(104)
      const back = decodeSiltAddress(a)
      expect([...back]).toEqual([...d])
      const view = core.Keypair.fromHashedDescriptor(back, 42)
      expect(view.ss58Address).toBe(kp.ss58Address)
      view.free()
      kp.free()
    }
  })

  test("typos, wrong lengths, non-canonical text and non-account descriptors are refused", () => {
    const kp = core.Keypair.fromSeed(seed(1), core.CryptoType.MlDsa65Fixed)
    const a = encodeSiltAddress(kp.hashedDescriptor)
    kp.free()
    for (let i = 5; i < a.length; i += 9) {
      const c = a[i] === "A" ? "B" : "A"
      expect(() => decodeSiltAddress(a.slice(0, i) + c + a.slice(i + 1))).toThrow()
    }
    expect(() => decodeSiltAddress(a.slice(0, -1))).toThrow()
    expect(() => decodeSiltAddress(`${a}A`)).toThrow()
    expect(() => decodeSiltAddress(a.replace("silt_", "tao_"))).toThrow()
    // last character carries 2 spare bits: a different spare-bit pattern isn't canonical
    const last = a[a.length - 1]
    const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
    const alt = B64[B64.indexOf(last) ^ 1]
    expect(() => decodeSiltAddress(a.slice(0, -1) + alt)).toThrow()
    // v1 (algorithm 11), wrong version, zero commitment: no silt_ form
    const d = new Uint8Array(66).fill(9)
    d[0] = 2
    for (const [alg, ok] of [
      [4, true],
      [5, true],
      [6, true],
      [7, true],
      [8, true],
      [9, true],
      [11, false],
      [1, false],
    ] as const) {
      d[1] = alg
      // fixed profiles must also pass the stateless check
      expect(isAccountDescriptor(d)).toBe(ok && (![5, 7, 9].includes(alg) || isValidFixed(d)))
    }
    d[1] = 11
    expect(() => encodeSiltAddress(d)).toThrow()
    d[1] = 5
    d[0] = 1
    expect(isAccountDescriptor(d)).toBe(false)
    const zero = new Uint8Array(66)
    zero[0] = 2
    zero[1] = 5
    expect(isAccountDescriptor(zero)).toBe(false)
  })
})

describe("the stateless check for fixed silt_ addresses", () => {
  const silt = (d: Uint8Array) => {
    // encoded without the wallet's checks, as a crafted address would be
    const sum = blake2b(
      new Uint8Array([...new TextEncoder().encode("silt/ms/v2/receiving"), ...d]),
      {
        dkLen: 32,
      }
    ).subarray(0, 8)
    return `silt_${Buffer.from([...d, ...sum]).toString("base64url")}`
  }
  const fixedWith = (n: number, alg = 5) => {
    const d = new Uint8Array(66)
    d[0] = 2
    d[1] = alg
    for (let i = 2; i < 66; i++) d[i] = (n * 131 + i * 17 + ((n * i) >> 3)) & 0xff
    return d
  }

  test("the wallet's account ID matches bittensor-core for every profile it derives", () => {
    for (let n = 0; n < 6; n++)
      for (const ct of ["MlDsa65", "MlDsa65Fixed"]) {
        const kp = core.Keypair.fromSeed(seed(n), core.CryptoType[ct])
        expect([...descriptorAccountId(kp.hashedDescriptor)]).toEqual([
          ...core.ss58Decode(kp.ss58Address),
        ])
        kp.free()
      }
  })

  test("real Ed25519 and Sr25519 public keys are caught as classical keys", async () => {
    await cryptoWaitReady()
    for (let n = 0; n < 16; n++) {
      expect(rejectsLegacyKeys(ed25519PairFromSeed(seed(n)).publicKey)).toBe(false)
      expect(rejectsLegacyKeys(sr25519PairFromSeed(seed(n)).publicKey)).toBe(false)
    }
  })

  test("the wallet's own fixed accounts pass", () => {
    for (let n = 0; n < 16; n++) {
      const kp = core.Keypair.fromSeed(seed(n), core.CryptoType.MlDsa65Fixed)
      expect(isValidFixed(kp.hashedDescriptor)).toBe(true)
      kp.free()
    }
  })

  test("a crafted fixed silt_ whose account is also a classical key is refused, not called a typo", () => {
    let found = 0
    for (let n = 0; found < 3 && n < 500; n++)
      for (const alg of [5, 7, 9]) {
        const d = fixedWith(n, alg)
        if (rejectsLegacyKeys(descriptorAccountId(d))) continue
        found++
        const a = silt(d)
        expect(a).toHaveLength(104)
        let code = ""
        try {
          decodeSiltAddress(a)
        } catch (e) {
          code = (e as SiltAddressError).code
        }
        expect(code).toBe("invalid")
        expect(isAccountDescriptor(d)).toBe(false)
        expect(() => encodeSiltAddress(d)).toThrow()
        // the same commitment under the rotating profile has no such rule
        const rotating = Uint8Array.from(d)
        rotating[1] = alg - 1
        expect([...decodeSiltAddress(silt(rotating))]).toEqual([...rotating])
      }
    expect(found).toBe(3)
  })

  test("in Send, an invalid fixed silt_ is not a Silt address", () => {
    for (let n = 0; n < 500; n++) {
      const d = fixedWith(n)
      if (rejectsLegacyKeys(descriptorAccountId(d))) continue
      let code = ""
      try {
        classifyInput(core, silt(d))
      } catch (e) {
        code = (e as AddressError).code
      }
      expect(code).toBe("not-silt")
      return
    }
    throw new Error("no crafted case found")
  })
})

describe("the 61-character silt_ form (audit SA-H1)", () => {
  test("a classical hashed account's silt_ gets the another-network message", () => {
    const kp = core.Keypair.fromSeed(seed(3), core.CryptoType.Hashed)
    const classical = kp.hashedReceivingAddress() as string
    kp.free()
    expect(classical).toMatch(/^silt_/)
    expect(classical).toHaveLength(61)
    let code = ""
    try {
      classifyInput(core, classical)
    } catch (e) {
      code = (e as AddressError).code
    }
    expect(code).toBe("other-network")
    expect(() => decodeSiltAddress(classical)).toThrow()
  })
})
