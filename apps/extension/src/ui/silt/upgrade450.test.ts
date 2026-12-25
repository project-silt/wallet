// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 (W7 W45-3): a site's call is checked against one runtime spec; it is signed only into a
// transaction for that spec. An upgrade between the check (or approval) and signing refuses it.
import { beforeEach, expect, test, vi } from "vitest"

const siltSign = vi.fn()
vi.mock("../api", () => ({ api: { siltSign } }))
const prepareTx = vi.fn()
vi.mock("./chain/tx", () => ({ prepareTx, assembleTx: vi.fn(), assembleLegacyTx: vi.fn() }))
vi.mock("./chain/recipients", () => ({ assertRecipientsCleared: vi.fn() }))
const { signAndSubmit, SPEC_CHANGED } = await import("./submit")

const tx = (specVersion: number, current = 100) =>
  ({
    genesis: "0xa",
    callHex: "0x00",
    payload: new Uint8Array(),
    era: { period: 64, current },
    specVersion,
  }) as never
const client = (best = 100) =>
  ({
    genesisHash: async () => "0xa",
    bestNumber: async () => best,
    runtime: async () => ({ decodeCall: () => ({}) }),
  }) as never
const account = { type: "keypair", address: "5x", curve: "silt-mldsa65" } as never
const reviewed = (specVersion: number) =>
  ({ tx: tx(specVersion), call: {}, summary: "", decoded: {} }) as never

vi.stubGlobal("chrome", { storage: { local: { get: async () => ({}) } } })
beforeEach(() => {
  vi.clearAllMocks()
  // signing is where these tests stop: reaching it means nothing refused before
  siltSign.mockRejectedValue(new Error("reached signing"))
})

test("the checked spec: signing goes ahead", async () => {
  await expect(
    signAndSubmit(client(), account, reviewed(508), { specVersion: 508 })
  ).rejects.toThrow("reached signing")
  expect(siltSign).toHaveBeenCalled()
})

test("upgraded between the site's check and the window's transaction: refused, nothing signed", async () => {
  await expect(
    signAndSubmit(client(), account, reviewed(509), { specVersion: 508 })
  ).rejects.toThrow(SPEC_CHANGED)
  expect(siltSign).not.toHaveBeenCalled()
})

test("upgraded after approval, while the transaction was refreshed: refused, nothing signed", async () => {
  // stale (best is 60 blocks on), so it is prepared again: same call bytes, new runtime spec
  prepareTx.mockResolvedValue(tx(509, 160))
  await expect(
    signAndSubmit(client(160), account, reviewed(508), { specVersion: 508 })
  ).rejects.toThrow(SPEC_CHANGED)
  expect(prepareTx).toHaveBeenCalled()
  expect(siltSign).not.toHaveBeenCalled()
})

test("the wallet's own sends have no site check to keep to", async () => {
  await expect(signAndSubmit(client(), account, reviewed(509))).rejects.toThrow("reached signing")
})

test("prepareTx records the runtime spec it built the payload with", async () => {
  const { prepareTx: real } = await vi.importActual<typeof import("./chain/tx")>("./chain/tx")
  const rt = {
    specVersion: 777,
    composeCall: () => new Uint8Array([1]),
    signaturePayloadParts: () => [new Uint8Array([2]), new Uint8Array([3])],
  }
  const c = {
    runtime: async () => rt,
    nonce: async () => 0,
    bestNumber: async () => 100,
    genesisHash: async () => "0x0a",
    metadataHash: async () => new Uint8Array(32),
    core: { eraBirth: () => 96 },
    call: async () => "0x00",
    runtimeApi: async () => ({ partial_fee: 1 }),
  } as never
  const prepared = await real(c, "5x", { pallet: "P", name: "m", params: {} })
  expect(prepared.specVersion).toBe(777)
})
