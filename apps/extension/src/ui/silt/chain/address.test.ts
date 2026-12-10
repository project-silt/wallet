// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, test } from "vitest"
import { type AddressCore, resolvePayee } from "./address"
import { nodeCore } from "./fixtures/runtime"

const core = nodeCore() as unknown as AddressCore
const alice = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
// silt/npos sdk/bittensor-core vectors (receiving.rs, mldsa.rs), Dec 10 silt_ prefix
const CLASSICAL = "silt_AQEHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB5Pe67H0woWt"
const MLDSA =
  "silt_AgQHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHR47Q4qOeF2M"

describe("resolvePayee", () => {
  test("an SS58 account pays itself", () => {
    expect(resolvePayee(core, ` ${alice} `)).toEqual({ account: alice })
  })
  test("Bittensor prefixes, spaces, capitals and junk are refused in plain words", () => {
    for (const bad of [`tao_${CLASSICAL.slice(5)}`, `bth2_${MLDSA.slice(5)}`, "BTH1_x"])
      expect(() => resolvePayee(core, bad)).toThrow(/Bittensor address/)
    expect(() => resolvePayee(core, `${alice} x`)).toThrow(/no spaces/)
    expect(() => resolvePayee(core, `SILT_${CLASSICAL.slice(5)}`)).toThrow(/small letters/)
    expect(() => resolvePayee(core, "5Grwva")).toThrow(/not a Silt address/)
    expect(() => resolvePayee(core, "")).toThrow(/Enter an address/)
  })
  test.runIf(typeof core.decodeReceivingAddress === "function")(
    "silt_ receiving addresses resolve to their account; a changed character is caught",
    () => {
      for (const address of [CLASSICAL, MLDSA]) {
        const p = resolvePayee(core, address)
        expect(p.receiving).toBe(address)
        expect(() => core.ss58Decode(p.account)).not.toThrow()
        const i = address.length - 3
        const typo = address.slice(0, i) + (address[i] === "A" ? "B" : "A") + address.slice(i + 1)
        expect(() => resolvePayee(core, typo)).toThrow(/mistyped/)
      }
    }
  )
  test.runIf(typeof core.decodeReceivingAddress !== "function")(
    "without the binding, silt_ asks for an update instead of failing silently",
    () => {
      expect(() => resolvePayee(core, CLASSICAL)).toThrow(/can't read silt_ addresses/)
    }
  )
})
