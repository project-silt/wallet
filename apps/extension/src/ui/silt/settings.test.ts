// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, test } from "vitest"
import {
  assertUsable,
  mainnetLive,
  type Network,
  nextAccepted,
  presetOf,
  resolveNetwork,
} from "./settings"

const testnet = presetOf("testnet")
const mainnet = presetOf("mainnet")
const HASH = `0x${"ab".repeat(32)}`
const OTHER = `0x${"cd".repeat(32)}`
const accepted = { genesis: HASH, sequence: 2, at: 1, noticed: true }
const file = (sequence: number, genesis = OTHER) => ({
  sequence,
  genesis,
  v1Genesis: "0x01",
  v1Height: 400_000,
  v1Block: "0x02",
  exportSha256: "03",
})

describe("resolveNetwork", () => {
  test("before mainnet passed its checks: mainnet, pending, with nothing to connect to", () => {
    const pending = { ...mainnet, pending: true }
    expect(resolveNetwork(undefined, undefined)).toEqual(pending)
    expect(resolveNetwork(mainnet, undefined)).toEqual(pending)
    // Versions before 4.1 saved a mainnet entry with no node.
    expect(resolveNetwork({ ...mainnet, endpoint: "" }, undefined)).toEqual(pending)
    expect(pending.genesis).toBeNull()
    expect(() => assertUsable(resolveNetwork(undefined, undefined))).toThrow("Connecting to Silt")
  })

  test("the testnet only when chosen, always pinned to its genesis", () => {
    expect(resolveNetwork(testnet, undefined)).toEqual(testnet)
    expect(resolveNetwork(testnet, accepted)).toEqual(testnet)
    expect(testnet.genesis).toMatch(/^0x[0-9a-f]{64}$/)
    expect(() => assertUsable(testnet)).not.toThrow()
    expect(() => assertUsable({ ...mainnet, genesis: HASH })).not.toThrow()
  })

  test("once mainnet passed its checks: mainnet, pinned to the hash that passed", () => {
    for (const stored of [undefined, mainnet, { ...mainnet, endpoint: "" }])
      expect(resolveNetwork(stored, accepted)).toEqual({ ...mainnet, genesis: HASH })
  })

  test("a saved testnet, local or custom choice stays after mainnet starts", () => {
    const old: Network = { ...testnet, endpoint: "wss://157-245-5-251.sslip.io/", genesis: null }
    expect(resolveNetwork(old, accepted)).toEqual(testnet)
    const custom: Network = { ...testnet, id: "custom", endpoint: "wss://x.example" }
    expect(resolveNetwork(custom, accepted)).toBe(custom)
    const local = presetOf("local")
    expect(resolveNetwork(local, accepted)).toBe(local)
  })

  test("a hash kept by a build without signatures counts for nothing", () => {
    expect(mainnetLive({ genesis: HASH, at: 1 } as never)).toBeUndefined()
  })

  test("a restarted mainnet carries the file its chain still has to pass", () => {
    const next = nextAccepted(accepted, file(3), false, 9)
    expect(resolveNetwork(undefined, next)).toMatchObject({ genesis: OTHER, unchecked: file(3) })
  })
})

describe("nextAccepted (audit SG-5)", () => {
  test("the first hash is kept only after its chain passed", () => {
    expect(nextAccepted(undefined, file(1), false, 9)).toBeUndefined()
    expect(nextAccepted(undefined, file(1), true, 9)).toEqual({
      genesis: OTHER,
      sequence: 1,
      at: 9,
    })
  })
  test("a lower or equal sequence changes nothing, even with another hash", () => {
    for (const checked of [true, false])
      for (const n of [1, 2]) {
        expect(nextAccepted(accepted, file(n), checked)).toBeUndefined()
        expect(nextAccepted(accepted, file(n, HASH), checked)).toBeUndefined()
      }
  })
  test("a higher one replaces the hash, is told to the user, and waits for its checks", () => {
    const next = nextAccepted(accepted, file(3), false, 9)
    expect(next).toEqual({
      genesis: OTHER,
      sequence: 3,
      at: 9,
      restarted: true,
      unchecked: file(3),
    })
    expect(nextAccepted(next, file(3), true, 10)?.unchecked).toBeUndefined()
    // The same chain signed again: only the sequence moves.
    expect(nextAccepted(accepted, file(3, HASH), false)).toEqual({ ...accepted, sequence: 3 })
  })
  test("signed again before its checks passed: the newer file is the one to pass (SG-9)", () => {
    const second = nextAccepted(accepted, file(3), false, 9)
    const third = nextAccepted(second, file(4), false, 10)
    expect(third).toMatchObject({ sequence: 4, unchecked: file(4), restarted: true })
    expect(nextAccepted(third, file(3), true)).toBeUndefined()
    expect(nextAccepted(third, file(4), true)).toMatchObject({ sequence: 4, unchecked: undefined })
  })
})
