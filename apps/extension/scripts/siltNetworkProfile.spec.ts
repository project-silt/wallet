import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { siltNetworkProfile } from "./siltNetworkProfile"

const directory = mkdtempSync(join(tmpdir(), "silt-rpc-profile-"))
const rpc = "https://rpc.example.invalid/"
const genesis = `0x${"ab".repeat(32)}`
const env = { SILT_MAINNET_RPC: rpc, SILT_MAINNET_GENESIS: genesis, SILT_MAINNET_RPC_CERT: join(directory, "pq.pem") }
describe("public RPC release pins", () => {
  beforeAll(() => {
    for (const [name, algorithm] of [["pq", "ML-DSA-65"], ["legacy", "ed25519"]]) {
      execFileSync("openssl", ["req", "-x509", "-newkey", algorithm, "-noenc", "-days", "1", "-subj", "/CN=rpc.example.invalid",
        "-addext", "subjectAltName=DNS:rpc.example.invalid", "-addext", "basicConstraints=CA:FALSE",
        "-keyout", join(directory, name + ".key"), "-out", join(directory, name + ".pem")], { stdio: "pipe" })
    }
  })
  afterAll(() => rmSync(directory, { recursive: true }))
  it("pins the released endpoint identity and chain", () => {
    expect(siltNetworkProfile(env)).toMatchObject({ name: "Silt mainnet", endpoint: rpc, genesis, cert: expect.any(String) })
    expect(siltNetworkProfile({ SILT_TESTNET_RPC: rpc, SILT_TESTNET_GENESIS: genesis, SILT_TESTNET_RPC_CERT: env.SILT_MAINNET_RPC_CERT })?.name).toBe("Public testnet")
    expect(siltNetworkProfile({})).toBeNull()
  })
  it("requires one valid public identity and one network", () => {
    for (const change of [
      { SILT_MAINNET_RPC_CERT: "" }, { SILT_MAINNET_RPC_CERT: join(directory, "legacy.pem") },
      { SILT_MAINNET_RPC_CERT: join(directory, "pq.key") }, { SILT_MAINNET_RPC: "https://other.example.invalid/" },
      { SILT_MAINNET_GENESIS: "" }, { SILT_MAINNET_RPC: "http://rpc.example.invalid/" },
      { SILT_MAINNET_RPC: "https://127.0.0.1/" }, { SILT_MAINNET_RPC: rpc + "path" },
      { SILT_MAINNET_PQ_CONNECTOR: "1" }, { SILT_TESTNET_RPC: rpc },
    ]) expect(() => siltNetworkProfile({ ...env, ...change })).toThrow()
  })
})
