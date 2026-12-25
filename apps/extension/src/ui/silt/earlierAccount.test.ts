// SPDX-License-Identifier: GPL-3.0-or-later
// Whether an earlier account may be used to receive on (audit WA-1).
import { beforeEach, expect, test, vi } from "vitest"

let signing: () => Promise<string>
vi.mock("./chain/reads", () => ({ legacySigning: () => signing() }))
let connect: () => Promise<object>
vi.mock("./hooks", () => ({ getClient: () => connect(), useNetwork: () => undefined }))
const { earlierText, isEarlier, lookUpEarlier, mayReceive } = await import("./earlierAccount")
const { presetOf } = await import("./settings")

const GENESIS = `0x${"a".repeat(64)}`
let store: Record<string, unknown>
vi.stubGlobal("chrome", { storage: { local: { get: async () => store } } })
beforeEach(() => {
  store = { siltMainnet: { genesis: GENESIS, sequence: 1, at: 0 } }
  signing = async () => "ready"
  connect = async () => ({})
})

test("mainnet: fine only when the chain says it was carried over", async () => {
  expect(await lookUpEarlier("5v1")).toEqual({ state: "ok" })
  signing = async () => "not-migrated"
  const lost = await lookUpEarlier("5v1")
  expect(lost).toEqual({ state: "lost" })
  expect(mayReceive(lost)).toBe(false)
  expect(earlierText(lost)).toContain("can never be moved")
})

test.each([
  ["signing is off", async () => "disabled"],
  ["the read fails", async () => Promise.reject(new Error("connection closed"))],
])("mainnet: %s, so it can't be checked and isn't called fine", async (_, answer) => {
  signing = answer
  const use = await lookUpEarlier("5v1")
  expect(use).toEqual({ state: "unchecked" })
  expect(mayReceive(use)).toBe(false)
  expect(earlierText(use)).toContain("can't check yet")
})

test("mainnet: no connection, and a node that never answers", async () => {
  connect = async () => Promise.reject(new Error("offline"))
  expect(await lookUpEarlier("5v1")).toEqual({ state: "unchecked" })
  vi.useFakeTimers()
  connect = () => new Promise(() => {})
  const asked = lookUpEarlier("5v1")
  await vi.advanceTimersByTimeAsync(9_000)
  expect(await asked).toEqual({ state: "unchecked" })
  vi.useRealTimers()
})

test("an own node on mainnet counts as mainnet", async () => {
  signing = async () => "not-migrated"
  const custom = { ...presetOf("local"), id: "custom" as const, genesis: GENESIS }
  expect(await lookUpEarlier("5v1", custom)).toEqual({ state: "lost" })
})

test("before mainnet passed its checks: not asked, and never fine", async () => {
  store = {}
  const here = await lookUpEarlier("5v1")
  expect(here).toEqual({ state: "unchecked" })
  expect(mayReceive(here)).toBe(false)
  expect(earlierText(here)).toMatch(/^The wallet can't check yet/)
})

test("on the testnet: said for that network only, never fine", async () => {
  store = { siltNetwork: presetOf("testnet") }
  const here = await lookUpEarlier("5v1")
  expect(here).toEqual({ state: "elsewhere", network: "Silt testnet", signsHere: true })
  expect(earlierText(here)).toMatch(/^Whether it can be used on Silt mainnet can't be checked yet/)
  signing = async () => "not-migrated"
  const not = await lookUpEarlier("5v1")
  expect(mayReceive(not)).toBe(true)
  expect(earlierText(not)).toMatch(/^This account can't be used on Silt testnet\. Whether/)
})

test("only accounts with an earlier key are asked about", () => {
  const a = { address: "5x", name: "", createdAt: 0 }
  expect(isEarlier({ ...a, type: "keypair", curve: "silt-legacy-mldsa65" })).toBe(true)
  expect(isEarlier({ ...a, type: "keypair", curve: "silt-mldsa65" })).toBe(false)
  expect(isEarlier({ ...a, type: "watch-only", isPortfolio: true })).toBe(false)
  expect(isEarlier(undefined)).toBe(false)
})
