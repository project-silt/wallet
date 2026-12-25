// SPDX-License-Identifier: GPL-3.0-or-later
import { encodeAddressSs58 } from "@talismn/crypto"
import { describe, expect, test } from "vitest"
import vectors from "./fixtures/silt_addresses.json"
import { mayHaveSiltForm, readSiltForms, siltOf } from "./siltForms"

const [rotating, , fixed] = vectors.accounts
const record = (descriptor: string, rest = "00") => `0x${descriptor}${rest}`
const other = encodeAddressSs58(new Uint8Array(32).fill(9), 42)

describe("which form is shown", () => {
  test("only a 5… Silt account can have a silt_ form", () => {
    expect(mayHaveSiltForm(rotating.ss58)).toBe(true)
    expect(mayHaveSiltForm(rotating.silt)).toBe(false)
    expect(mayHaveSiltForm(`0x${"ab".repeat(20)}`)).toBe(false)
    expect(mayHaveSiltForm(encodeAddressSs58(new Uint8Array(32).fill(9), 0))).toBe(false)
  })
})

describe("the chain's key record", () => {
  test("a rotating or fixed account: its silt_ form", () => {
    expect(siltOf(rotating.ss58, record(rotating.descriptor))).toEqual({ silt: rotating.silt })
    expect(siltOf(fixed.ss58, record(fixed.descriptor))).toEqual({ silt: fixed.silt })
  })
  test("no record: no silt_ form", () => {
    expect(siltOf(rotating.ss58, null)).toEqual({})
    expect(siltOf(rotating.ss58, undefined)).toEqual({})
  })
  test("an account from before December 2026 (profile 11): no silt_ form", () => {
    expect(siltOf(rotating.ss58, `0x020b${"07".repeat(64)}`)).toEqual({})
  })
  test("a record of another account is never shown for this one", () => {
    expect(siltOf(other, record(rotating.descriptor))).toEqual({ isMismatch: true })
  })
})

describe("reading the chain", () => {
  const chain = (records: Record<string, string>, calls: unknown[][] = []) => ({
    runtime: async () => ({
      // the key is the account itself, so the fake can find it
      storageKey: (_: string, __: string, [a]: string[]) => new TextEncoder().encode(a),
    }),
    call: async (_: string, params: unknown[] = []) => {
      calls.push(params)
      const keys = params[0] as string[]
      const hexOf = (a: string) => `0x${Buffer.from(a).toString("hex")}`
      return [
        {
          changes: keys.map((k) => {
            const account = Object.keys(records).find((a) => hexOf(a) === k)
            return [k.toUpperCase().replace("0X", "0x"), account ? records[account] : null]
          }),
        },
      ]
    },
  })

  test("each account: its silt_ form, or null", async () => {
    const found = await readSiltForms(
      chain({
        [rotating.ss58]: record(rotating.descriptor),
        [other]: record(fixed.descriptor),
      }) as never,
      [rotating.ss58, other, fixed.ss58, "0xabc", rotating.ss58]
    )
    expect(found).toEqual({ [rotating.ss58]: rotating.silt, [other]: null, [fixed.ss58]: null })
  })
  test("many accounts: one read per 60", async () => {
    const calls: unknown[][] = []
    const many = Array.from({ length: 130 }, (_, i) =>
      encodeAddressSs58(new Uint8Array(32).fill(i + 1), 42)
    )
    const found = await readSiltForms(chain({}, calls) as never, many)
    expect(calls).toHaveLength(3)
    expect(Object.values(found).every((v) => v === null)).toBe(true)
  })
  test("nothing to read: no call", async () => {
    const calls: unknown[][] = []
    expect(await readSiltForms(chain({}, calls) as never, ["0xabc"])).toEqual({})
    expect(calls).toHaveLength(0)
  })
})
