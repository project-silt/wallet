// SPDX-License-Identifier: GPL-3.0-or-later
// The shared silt_ address vectors (bittensor-core tests/vectors/silt_addresses.json, generated
// with curve25519-dalek and checked by W7), copied byte for byte from silt/npos branch
// silt/addr-silt commit fcb7598ce. Every case must hold: accept with the expected account, or
// refuse for the expected reason. A new copy must change SHA256 below.
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, test } from "vitest"
import { nodeCore } from "./fixtures/runtime"
import { type AddressError, classifyInput, type RecipientCore } from "./recipients"
import {
  decodeSiltAddress,
  descriptorAccountId,
  edwardsDecompresses,
  encodeSiltAddress,
  isAccountDescriptor,
  rejectsLegacyKeys,
  ristrettoDecompresses,
  SiltAddressError,
} from "./siltAddress"

const SHA256 = "19d8d8001a3fe7fa1c6b8a863d6cd7881b944ff1370fea485f6eb8ff1bf4c139"
const raw = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "fixtures/silt_addresses.json")
)
type Vectors = {
  accounts: {
    account: string
    crypto_type: number
    descriptor: string
    name: string
    profile: number
    seed: string
    silt: string
    ss58: string
  }[]
  bad: { address: string; case: string; expect: string; ss58?: string; not_ss58?: string }[]
  curve_check: {
    account: string
    case: string
    classical_point: boolean
    edwards: boolean
    ristretto: boolean
  }[]
  v1_accounts: { descriptor: string; expect: string; silt_that_must_be_refused: string }[]
}
const V = JSON.parse(raw.toString()) as Vectors
// biome-ignore lint/suspicious/noExplicitAny: the wasm bindings' Node build is untyped here
const core = nodeCore() as any
const hex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (b) => Number.parseInt(b, 16))
const toHex = (b: Uint8Array) => Buffer.from(b).toString("hex")

/** What the wallet's strict decoder says: "accept" or "refuse:<its code>". */
const decoder = (address: string) => {
  try {
    decodeSiltAddress(address)
    return "accept"
  } catch (e) {
    return `refuse:${e instanceof SiltAddressError ? e.code : "other"}`
  }
}
/** What Send says. */
const send = (address: string) => {
  try {
    return { ok: classifyInput(core as RecipientCore, address) }
  } catch (e) {
    return { error: (e as AddressError).code }
  }
}

describe("shared silt_ vectors", () => {
  test("the fixture is the reviewed file", () => {
    expect(createHash("sha256").update(raw).digest("hex")).toBe(SHA256)
    expect(V.accounts).toHaveLength(12)
    expect(V.bad).toHaveLength(18)
  })

  test("every v2 profile (4–9): the silt_ address, its account and its 5… form", () => {
    for (const v of V.accounts) {
      const d = hex(v.descriptor)
      expect(encodeSiltAddress(d), v.name).toBe(v.silt)
      expect(toHex(decodeSiltAddress(v.silt)), v.name).toBe(v.descriptor)
      expect(toHex(descriptorAccountId(d)), v.name).toBe(v.account)
      expect(core.ss58Encode(hex(v.account), 42), v.name).toBe(v.ss58)
      expect(isAccountDescriptor(d), v.name).toBe(true)
      expect(send(v.silt), v.name).toEqual({ ok: { account: v.ss58, converted: true } })
      expect(send(v.ss58), v.name).toEqual({ ok: { account: v.ss58 } })
      // bittensor-core derives the same key from the seed
      const kp = core.Keypair.fromSeed(hex(v.seed), v.crypto_type)
      expect(kp.ss58Address, v.name).toBe(v.ss58)
      expect(toHex(kp.hashedDescriptor), v.name).toBe(v.descriptor)
      kp.free()
    }
  })

  // The reason each vector names, as the wallet's decoder and Send report it.
  const DECODER: Record<string, string> = {
    checksum: "refuse:typo",
    length: "refuse:typo",
    encoding: "refuse:typo",
    prefix: "refuse:typo",
    invalid_descriptor: "refuse:typo",
    fixed_account_is_curve_point: "refuse:invalid",
    not_a_silt_address: "refuse:typo",
  }
  const SEND: Record<string, string> = {
    checksum: "typo",
    length: "typo",
    encoding: "typo",
    invalid_descriptor: "typo",
    fixed_account_is_curve_point: "not-silt",
    not_a_silt_address: "other-network",
  }

  test("every refusal, for the stated reason", () => {
    for (const v of V.bad) {
      if (v.expect === "accept") {
        expect(decoder(v.address), v.case).toBe("accept")
        const r = send(v.address)
        expect(r.ok?.account, v.case).toBe(v.ss58)
        expect(r.ok?.account, v.case).not.toBe(v.not_ss58)
        continue
      }
      const reason = v.expect.replace(/^refuse:/, "")
      expect(DECODER[reason], `unknown reason ${reason}`).toBeDefined()
      expect(decoder(v.address), v.case).toBe(DECODER[reason])
      const r = send(v.address)
      if (/^\s/.test(v.address)) continue // see the next test
      expect(r.ok, v.case).toBeUndefined()
      if (reason === "prefix") {
        // tao_ is Bittensor's; SILT_ is a mistyped prefix. A leading space is refused by the
        // decoder; Send trims what's pasted around an address, so it reads the address inside.
        if (v.address.startsWith("tao_")) expect(r.error, v.case).toBe("bittensor")
        else expect(r.error, v.case).toBe("typo")
      } else expect(r.error, v.case).toBe(SEND[reason])
    }
  })

  test("a leading space: refused by the decoder, trimmed by Send to the same account", () => {
    const v = V.bad.find((b) => /^\s/.test(b.address))!
    expect(decoder(v.address)).toBe("refuse:typo")
    expect(send(v.address).ok?.converted).toBe(true)
    expect(send(v.address).ok?.account).toBe(send(v.address.trim()).ok?.account)
  })

  test("curve check: Edwards (ZIP-215) and Ristretto exactly as curve25519-dalek decides", () => {
    for (const v of V.curve_check) {
      const a = hex(v.account)
      expect(edwardsDecompresses(a), v.case).toBe(v.edwards)
      expect(ristrettoDecompresses(a), v.case).toBe(v.ristretto)
      expect(rejectsLegacyKeys(a), v.case).toBe(!v.classical_point)
    }
  })

  test("v1 accounts have no silt_ form, ever", () => {
    for (const v of V.v1_accounts) {
      expect(v.expect).toBe("refuse:v1_account")
      expect(isAccountDescriptor(hex(v.descriptor))).toBe(false)
      expect(() => encodeSiltAddress(hex(v.descriptor))).toThrow()
      expect(decoder(v.silt_that_must_be_refused)).not.toBe("accept")
      expect(send(v.silt_that_must_be_refused).ok).toBeUndefined()
    }
  })
})
