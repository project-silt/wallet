// W7 W443-1 (4.4.3): one account written three ways is one account.
import { u8aToHex } from "@polkadot/util"
import { encodeAddress } from "@polkadot/util-crypto"
import { expect, test } from "vitest"
import { accountIdHex, sameAccount } from "./sameAccount"
import { decodeSiltAddress, descriptorAccountId } from "./siltAddress"

const SILT =
  "silt_AgQHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHR47Q4qOeF2M"
const id = descriptorAccountId(decodeSiltAddress(SILT))
const ss58 = encodeAddress(id, 42)
const hex = u8aToHex(id)

test("5…, 0x… and silt_… of one account are the same account", () => {
  expect(sameAccount(ss58, hex)).toBe(true)
  expect(sameAccount(hex.toUpperCase().replace("0X", "0x"), ss58)).toBe(true)
  expect(sameAccount(SILT, ss58)).toBe(true)
  expect(sameAccount(SILT, hex)).toBe(true)
  expect(accountIdHex(ss58)).toBe(hex)
})
test("another account isn't", () => {
  const other = encodeAddress(new Uint8Array(32).fill(9), 42)
  expect(sameAccount(other, ss58)).toBe(false)
  expect(sameAccount(`0x${"09".repeat(32)}`, ss58)).toBe(false)
})
test("what doesn't decode is compared as written", () => {
  expect(sameAccount("5me", "5me")).toBe(true)
  expect(sameAccount("5me", ss58)).toBe(false)
  expect(sameAccount(undefined, ss58)).toBe(false)
  expect(sameAccount({ Id: ss58 }, ss58)).toBe(false)
})
