// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest"
import { SiltClient } from "./client"
import { nposRuntime } from "./fixtures/runtime"
import { cleanSubnetName, legacySigning, pickHotkey, subnets, tickerOf } from "./reads"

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

it("a chosen validator stays chosen while it is in the list (audit AS-L1)", () => {
  const staked = [{ hotkey: "first" }, { hotkey: "second" }]
  expect(pickHotkey("second", staked)).toBe("second")
  expect(pickHotkey("", staked)).toBe("first")
  expect(pickHotkey("gone", staked)).toBe("first")
  expect(pickHotkey("second", [])).toBe("")
})

describe("a subnet's ticker", () => {
  it("is what its owner put in the identity", () => {
    expect(tickerOf("ticker=ORCA")).toBe("ORCA")
    expect(tickerOf("team=x; ticker=orca, more")).toBe("ORCA")
  })
  it("is refused when it could mislead (W7, TK-1)", () => {
    const bad =
      "SILT silt SILT2 S1LT SILTY ALPHA ALPHA1 ALPHAX SN2 sn44 SN1O SNIO SN 1000 E9 0RCA A USDT " +
      "BITCOIN TETHER ETHEREUM TAO BTC ETH USDC DOT SOL BNB XRP DAI TOOLONGATICKER BY_TE BYTÉ"
    for (const t of bad.split(" ")) expect(tickerOf(`ticker=${t}`), t).toBeNull()
    for (const t of ["", "ORCA", "ticker="]) expect(tickerOf(t), t).toBeNull()
  })
  it("is nobody's when two subnets claim it, and every unit is different", async () => {
    const identity = (subnet_name: string, additional = "") => ({ subnet_name, additional })
    const maps: Record<string, [number, unknown][]> = {
      NetworksAdded: [0, 1, 2, 3, 4].map((n) => [n, true]),
      TokenSymbol: [],
      SubnetIdentitiesV3: [
        [1, identity("First", "ticker=BYTE")],
        [2, identity("ORCA test subnet", "ticker=ORCA")],
        [3, identity("Copy", "ticker=byte")],
      ],
    }
    const client = { storageMap: async (_: string, name: string) => maps[name] }
    const list = await subnets(client as never)
    expect(list.map((s) => [s.netuid, s.ticker, s.symbol, s.name])).toEqual([
      [1, null, "SN1", "First"],
      [2, "ORCA", "ORCA", "ORCA test subnet"],
      [3, null, "SN3", "Copy"],
      [4, null, "SN4", "Subnet 4"],
    ])
  })
})

describe("a subnet's name (W7, TK-2)", () => {
  it("can't carry another subnet's number", () => {
    for (const bad of [
      "ORCA · SN2",
      "ORCA SN2",
      "ORCA•sn 2",
      "ORCA (SN2)",
      "ORCA | SN-2",
      "ORCA · ＳＮ２",
      "ORCA Subnet 2",
      "ORCA netuid 2",
      "ORCA (subnet 12)",
    ])
      expect(cleanSubnetName(bad), bad).toBe("ORCA")
    expect(cleanSubnetName("Cast A SN4")).toBe("Cast A")
    expect(cleanSubnetName("SN2")).toBeUndefined()
    expect(cleanSubnetName("A · B")).toBe("A - B")
  })
  it("has no invisible or direction characters", () => {
    expect(cleanSubnetName("OR\u200bCA\u202e\u2066 \u0007test\u3164")).toBe("ORCA test")
    expect(cleanSubnetName("ORCA S\u200bN2")).toBe("ORCA")
    expect(cleanSubnetName("\u202e\u200b")).toBeUndefined()
  })
  it("can't put a number together, or write it with look-alike letters (W7, TK-3)", () => {
    expect(cleanSubnetName("ORCA SN SN9 2")).toBe("ORCA")
    expect(cleanSubnetName("ORCA SN SN SN9 2 2")).toBe("ORCA")
    expect(cleanSubnetName("ORCA · \u0405N2")).toBe("ORCA")
    expect(cleanSubnetName("ORCA · S\u039d2")).toBe("ORCA")
  })
  it("takes out a number behind a word in look-alike letters (W7, TK-6)", () => {
    for (const bad of [
      "ORCA Subn\u0435t 2",
      "ORCA (\u0405ubnet 2)",
      "ORCA \u0455\u03c5\u042c\u043fe\u0442-7",
      "ORCA netu\u0456d 3",
      "ORCA n\u0435tui\u0501 3",
    ])
      expect(cleanSubnetName(bad), bad).toBe("ORCA")
    expect(cleanSubnetName("Subn\u0435t 2")).toBeUndefined()
    for (const ok of ["Subnet builders", "Подсеть 2", "Planet 9"])
      expect(cleanSubnetName(ok)).toBe(ok)
  })
  it("can't be SILT or a known coin (W7, TK-4, TK-5)", () => {
    for (const bad of "SILT silt USDT Bitcoin T.A.O USDT·SN2 S\u0406LT \u0405ILT U\u0405DT \u0422AO".split(
      " "
    ))
      expect(cleanSubnetName(bad), bad).toBeUndefined()
    expect(cleanSubnetName("Bitcoin miners")).toBe("Bitcoin miners")
  })
  it("keeps ordinary names", () => {
    for (const ok of ["ORCA test subnet", "Crypto-42", "Données", "数据"])
      expect(cleanSubnetName(ok)).toBe(ok)
  })
})
