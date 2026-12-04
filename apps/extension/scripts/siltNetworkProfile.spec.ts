import { describe, expect, it } from "vitest"

import { siltNetworkProfile } from "./siltNetworkProfile"

const rpc = "https://rpc.example.invalid/silt"
const genesis = `0x${"ab".repeat(32)}`
describe("Silt wallet public network configuration", () => {
  it("ships a loopback-only build when no deployment is configured", () => {
    expect(siltNetworkProfile({})).toBeNull()
  })
  it("pins exactly the configured mainnet path and genesis", () => {
    expect(siltNetworkProfile({ SILT_MAINNET_RPC: rpc, SILT_MAINNET_GENESIS: genesis })).toEqual({
      name: "Silt mainnet", endpoint: rpc, genesis, origin: "https://rpc.example.invalid",
    })
  })
  it("preserves explicitly selected public test builds", () => {
    expect(siltNetworkProfile({ SILT_TESTNET_RPC: rpc, SILT_TESTNET_GENESIS: genesis })?.name).toBe("Public testnet")
  })
  it("rejects empty, incomplete, ambiguous and insecure public configurations", () => {
    for (const env of [
      { SILT_MAINNET_RPC: "" }, { SILT_MAINNET_RPC: rpc }, { SILT_MAINNET_GENESIS: genesis },
      { SILT_MAINNET_RPC: rpc, SILT_MAINNET_GENESIS: "0x12" },
      { SILT_MAINNET_RPC: rpc, SILT_MAINNET_GENESIS: genesis, SILT_TESTNET_RPC: rpc },
      { SILT_MAINNET_RPC: "http://rpc.example.invalid", SILT_MAINNET_GENESIS: genesis },
      { SILT_MAINNET_RPC: "https://127.0.0.1", SILT_MAINNET_GENESIS: genesis },
    ]) expect(() => siltNetworkProfile(env)).toThrow()
  })
})
