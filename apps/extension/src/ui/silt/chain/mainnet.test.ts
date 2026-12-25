// SPDX-License-Identifier: GPL-3.0-or-later
// The mainnet checks (WALLET-MAINNET-CHECKS.md): one server that passes, then one wrong answer
// at a time. The runtime is the real one, from the testnet's metadata.
import { describe, expect, test } from "vitest"
import { toHex } from "./client"
import { nposRuntime } from "./fixtures/runtime"
import { checkMainnet, issuedThrough, readPredecessor, SWITCH_HEIGHT, V1_GENESIS } from "./mainnet"

const rt = nposRuntime("testnet-502")
const GENESIS = `0x${"ab".repeat(32)}`
const TESTNET = "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534"
const BLOCK = "cd".repeat(32)
const EXPORT = "ef".repeat(32)
const OFFSET_KEY = toHex(rt.storageKey("SubtensorModule", "SiltHeightOffset", []))
const MINTED_KEY = toHex(rt.storageKey("SubtensorModule", "SiltMinted", []))
/** 100,000 SILT, in grains, and one block's 0.25 SILT */
const START = 100_000_000_000_000
const BLOCK_REWARD = 250_000_000
const signed = {
  sequence: 1,
  genesis: GENESIS,
  v1Genesis: V1_GENESIS,
  v1Height: SWITCH_HEIGHT,
  v1Block: `0x${BLOCK}`,
  exportSha256: EXPORT,
}
/** The testnet's own record, read from its genesis on Dec 11 2026. */
const TESTNET_RECORD = `0x013ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b16bb0100${"72".repeat(128)}`
const le = (n: number, bytes: number) =>
  Array.from({ length: bytes }, (_, i) =>
    ((n / 256 ** i) & 255).toString(16).padStart(2, "0")
  ).join("")
const record = (o: { format?: string; old?: string; height?: number; tail?: string } = {}) =>
  `0x${o.format ?? "01"}${(o.old ?? V1_GENESIS).slice(2)}${le(o.height ?? SWITCH_HEIGHT, 4)}${BLOCK}${o.tail ?? `${"00".repeat(32)}${EXPORT}${"00".repeat(32)}`}`

const minted = (blocks: number) => `0x${le(START + blocks * BLOCK_REWARD, 8)}`

type Answers = Record<string, unknown>
const good: Answers = {
  chain_getBlockHash: GENESIS,
  system_chain: "Silt",
  system_chainType: "Live",
  system_properties: { ss58Format: 42, tokenDecimals: 9, tokenSymbol: "SILT" },
  state_getRuntimeVersion: { specName: "node-subtensor", specVersion: 504 },
  chain_getFinalizedHead: "0xhead",
  chain_getHeader: { number: "0x64" },
  minted: `0x${le(START + 100 * BLOCK_REWARD, 8)}`,
  record: record(),
  offset: `0x${le(SWITCH_HEIGHT, 8)}`,
  hashedAccounts: true,
}
const check = (change: Answers = {}, file: typeof signed | undefined = signed) => {
  const a = { ...good, ...change }
  return checkMainnet(
    {
      call: (async (method: string, params: unknown[] = []) => {
        if (method === "state_getStorage") {
          expect(params[1]).toBe("0xhead")
          return params[0] === OFFSET_KEY
            ? a.offset
            : params[0] === MINTED_KEY
              ? a.minted
              : a.record
        }
        return a[method]
      }) as never,
      runtime: (async () => rt) as never,
      storage: (async () => a.hashedAccounts) as never,
    },
    { signed: file, notThese: [TESTNET] }
  )
}

describe("checkMainnet", () => {
  test("the signed chain that passes everything is mainnet", async () => {
    expect(await check()).toEqual({ state: "live", signed })
    expect((await check({ chain_getHeader: { number: "0x1" }, minted: minted(1) })).state).toBe(
      "live"
    )
  })

  test("v1 still answering, or no finalized block yet, is not started", async () => {
    expect(await check({ chain_getBlockHash: V1_GENESIS })).toEqual({ state: "not-started" })
    expect(await check({ chain_getHeader: { number: "0x0" } })).toEqual({ state: "not-started" })
  })

  test("without a signed file it waits, whatever the chain says about itself", async () => {
    const a = { ...good }
    const none = await checkMainnet({ call: (async (m: string) => a[m]) as never } as never, {
      signed: undefined,
      notThese: [TESTNET],
    })
    expect(none).toEqual({ state: "waiting" })
  })

  test("the minted total is a range at that block (audit SG-3)", async () => {
    const state = async (grains: number) => (await check({ minted: `0x${le(grains, 8)}` })).state
    expect(await state(START)).toBe("live")
    expect(await state(START - 1)).toBe("refused")
    expect(await state(START + 100 * BLOCK_REWARD)).toBe("live")
    expect(await state(START + 100 * BLOCK_REWARD + 1)).toBe("refused")
  })

  test.each<[string, Answers]>([
    ["the testnet", { chain_getBlockHash: TESTNET }],
    ["no genesis hash", { chain_getBlockHash: null }],
    ["another name", { system_chain: "Silt Testnet" }],
    ["a development chain", { system_chainType: "Development" }],
    [
      "another token",
      { system_properties: { ss58Format: 42, tokenDecimals: 9, tokenSymbol: "TAO" } },
    ],
    ["no properties", { system_properties: null }],
    ["v1's runtime name", { state_getRuntimeVersion: { specName: "silt-pq", specVersion: 504 } }],
    [
      "an old runtime",
      { state_getRuntimeVersion: { specName: "node-subtensor", specVersion: 502 } },
    ],
    ["no record", { record: null }],
    ["the testnet's record", { record: TESTNET_RECORD }],
    ["a record from another chain", { record: record({ old: GENESIS }) }],
    ["a record at 399,999", { record: record({ height: SWITCH_HEIGHT - 1 }) }],
    ["another record format", { record: record({ format: "02" }) }],
    ["a longer record", { record: record({ tail: "00".repeat(97) }) }],
    ["a record of another export", { record: record({ tail: "00".repeat(96) }) }],
    ["no minted total", { minted: null }],
    ["no offset", { offset: null }],
    ["the testnet's offset", { offset: `0x${le(113_430, 8)}` }],
    ["post-quantum accounts off", { hashedAccounts: false }],
    ["post-quantum accounts unset", { hashedAccounts: null }],
  ])("refused: %s", async (_name, change) => {
    expect((await check(change)).state).toBe("refused")
  })

  test.each<[string, Partial<typeof signed>]>([
    ["another genesis hash", { genesis: `0x${"11".repeat(32)}` }],
    ["another v1 chain", { v1Genesis: `0x${"11".repeat(32)}` }],
    ["another height", { v1Height: 399_999 }],
    ["another block 400,000", { v1Block: `0x${"11".repeat(32)}` }],
    ["another export", { exportSha256: "11".repeat(32) }],
  ])("refused: the signed file names %s", async (_name, change) => {
    expect((await check({}, { ...signed, ...change })).state).toBe("refused")
  })
})

test("issued_through, as the runtime computes it", () => {
  expect(issuedThrough(400_000n)).toBe(100_000_000_000_000n)
  expect(issuedThrough(42_000_000n)).toBe(10_500_000_000_000_000n)
  expect(issuedThrough(42_000_001n)).toBe(10_500_000_125_000_000n)
})

test("the record's layout", () => {
  expect(readPredecessor(TESTNET_RECORD)).toMatchObject({ oldGenesis: V1_GENESIS, height: 113_430 })
  expect(readPredecessor(record())).toEqual({
    oldGenesis: V1_GENESIS,
    height: SWITCH_HEIGHT,
    blockHash: `0x${BLOCK}`,
    exportSha256: EXPORT,
  })
})
