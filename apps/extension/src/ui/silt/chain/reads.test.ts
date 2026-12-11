// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest"
import { SiltClient } from "./client"
import { nposRuntime } from "./fixtures/runtime"
import { legacySigning } from "./reads"

/** A client whose node has written nothing: every storage key is empty. */
function emptyChain(legacyRecord: string | null) {
  const rt = nposRuntime()
  const fake = Object.create(SiltClient.prototype)
  fake.runtime = async () => rt
  fake.storage = async () => null
  // MlDsaAccounts is read straight through state_getStorage; answer it separately.
  fake.call = async (_m: string, [key]: [string]) =>
    key.includes(toHexPrefix(rt)) ? legacyRecord : null
  return fake as SiltClient
}
const toHexPrefix = (rt: ReturnType<typeof nposRuntime>) =>
  Array.from(rt.storagePrefix("HashedAccounts", "MlDsaAccounts"), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("")

describe("storageOrDefault", () => {
  it("returns the metadata default for an unwritten ValueQuery item", async () => {
    const c = emptyChain(null)
    expect(await c.storageOrDefault("Staking", "ValidatorCount")).toBe(0)
    expect(await c.storage("Staking", "ValidatorCount")).toBeNull()
  })
})

describe("legacySigning", () => {
  it("uses the genesis default of HashedAccountsEnabled (true) when the key is unwritten", async () => {
    const legacy = "5D6FeUcf4HZVV7oJq6FaGoHKwCjjWSPgvoDyu5fUtLXBugsH"
    expect(await emptyChain(null).storageOrDefault("AdminUtils", "HashedAccountsEnabled")).toBe(
      true
    )
    expect(await legacySigning(emptyChain(`0x020b${"00".repeat(8)}`), legacy)).toBe("ready")
    expect(await legacySigning(emptyChain(null), legacy)).toBe("not-migrated")
  })
})
