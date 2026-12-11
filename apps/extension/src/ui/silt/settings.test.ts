// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, test } from "vitest"
import { DEFAULT_NETWORK, type Network, PRESETS, presetOf, resolveNetwork } from "./settings"

const testnet = presetOf("testnet")!

describe("resolveNetwork", () => {
  test("a new wallet uses the default network, which has a node and a pinned genesis", () => {
    expect(DEFAULT_NETWORK).toBe("testnet")
    expect(resolveNetwork(undefined)).toEqual(testnet)
    expect(testnet.endpoint).toBe("wss://testnet-rpc.siltnetwork.org")
    expect(testnet.genesis).toMatch(/^0x[0-9a-f]{64}$/)
  })

  test("the empty mainnet preset saved by an earlier version becomes the default", () => {
    const saved = { ...PRESETS[0], endpoint: "" }
    expect(saved.id).toBe("mainnet")
    expect(resolveNetwork(saved)).toEqual(testnet)
  })

  test("the preset of the old testnet becomes today's testnet", () => {
    const old: Network = { ...testnet, endpoint: "wss://157-245-5-251.sslip.io/", genesis: null }
    expect(resolveNetwork(old)).toEqual(testnet)
  })

  test("a custom node and the local node are kept as saved", () => {
    const custom: Network = {
      ...testnet,
      id: "custom",
      name: "Custom node",
      endpoint: "wss://x.example",
    }
    expect(resolveNetwork(custom)).toBe(custom)
    const local = presetOf("local")!
    expect(resolveNetwork(local)).toBe(local)
  })
})
