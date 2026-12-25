import { encodeAddressSs58 } from "@talismn/crypto"
import { validatorText } from "@ui/silt/chain/validatorNames"
import { shortenAddress } from "@ui/util/shortenAddress"
import { describe, expect, test } from "vitest"
import vectors from "../../../silt/chain/fixtures/silt_addresses.json"
import { splitValidatorLabel } from "./ValidatorLabel"

const [{ ss58: account, silt }] = vectors.accounts
const short = shortenAddress(account)
const classical = encodeAddressSs58(new Uint8Array(32).fill(3), 42)

describe("a validator's label in its two parts", () => {
  test("a unique name with a known silt_ form: the name alone, never the silt_ form", () => {
    const text = validatorText(account, { name: "Acme", isUnique: true, silt })
    expect(text).toBe("Acme")
    expect(splitValidatorLabel(text)).toEqual({ name: "Acme", address: "" })
  })
  test("no name: the short 5… address alone, never the silt_ form", () => {
    const text = validatorText(account, { isUnique: false, silt })
    expect(text).toBe(short)
    expect(splitValidatorLabel(text)).toEqual({ name: "", address: short })
  })
  test("no silt_ form can exist: the 5… form, with the name where it isn't the only one", () => {
    const text = validatorText(classical, { name: "Acme", isUnique: false })
    expect(splitValidatorLabel(text)).toEqual({
      name: "Acme",
      address: shortenAddress(classical),
    })
    expect(splitValidatorLabel(validatorText(classical, undefined))).toEqual({
      name: "",
      address: shortenAddress(classical),
    })
  })
  test("a name with brackets of its own keeps them", () => {
    expect(splitValidatorLabel(`Acme (EU) (${short})`)).toEqual({
      name: "Acme (EU)",
      address: short,
    })
  })
  test("a key record of another account: the full address, as one part", () => {
    expect(splitValidatorLabel(account)).toEqual({ name: account, address: "" })
  })
  test("a name alone", () => {
    expect(splitValidatorLabel("Acme")).toEqual({ name: "Acme", address: "" })
  })
})
