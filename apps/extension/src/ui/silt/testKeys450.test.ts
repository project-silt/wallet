// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, BH-27: the wallet's list of well-known public test keys is exactly what //Alice to
// //Ferdie, each also with //stash, derive to as sr25519 and ed25519 in Silt's 5… form. Runs in
// Node: under jsdom the derived addresses come out with other check digits.
import { createRequire } from "node:module"
import { beforeAll, expect, test } from "vitest"
import { isPublicTestKey, PUBLIC_TEST_KEYS } from "./chain/recipients"

const derived: string[] = []
beforeAll(async () => {
  const require = createRequire(import.meta.url)
  const { Keyring } = require("@polkadot/keyring")
  const { cryptoWaitReady } = require("@polkadot/util-crypto")
  await cryptoWaitReady()
  for (const type of ["sr25519", "ed25519"]) {
    const k = new Keyring({ type, ss58Format: 42 })
    for (const n of ["Alice", "Bob", "Charlie", "Dave", "Eve", "Ferdie"])
      for (const s of ["", "//stash"]) derived.push(k.addFromUri(`//${n}${s}`).address)
  }
})

test("the list is //Alice to //Ferdie with //stash, sr25519 and ed25519, derived", () => {
  expect(derived).toHaveLength(24)
  expect(derived).toContain("5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY")
  expect([...PUBLIC_TEST_KEYS].sort()).toEqual([...derived].sort())
  for (const a of derived) expect(isPublicTestKey(a)).toBe(true)
})
