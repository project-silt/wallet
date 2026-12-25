// SPDX-License-Identifier: GPL-3.0-or-later
// A review is for one chain: nothing is signed if the wallet moved to another (audit MC-1).
import { beforeEach, expect, test, vi } from "vitest"

const siltSign = vi.fn()
vi.mock("../api", () => ({ api: { siltSign } }))
const prepareTx = vi.fn()
vi.mock("./chain/tx", () => ({ prepareTx, assembleTx: vi.fn(), assembleLegacyTx: vi.fn() }))
const assertRecipientsCleared = vi.fn()
vi.mock("./chain/recipients", () => ({ assertRecipientsCleared }))
const { review, signAndSubmit, WRONG_CHAIN } = await import("./submit")

const tx = (genesis: string, current = 100) =>
  ({ genesis, callHex: "0x00", payload: new Uint8Array(), era: { period: 64, current } }) as never
const client = (genesis: string, best = 100) =>
  ({
    genesisHash: async () => genesis,
    bestNumber: async () => best,
    runtime: async () => ({ decodeCall: () => ({}) }),
  }) as never
const account = { type: "keypair", address: "5x", curve: "silt-mldsa65" } as never
const reviewed = (genesis: string) =>
  ({ tx: tx(genesis), call: {}, summary: "", decoded: {} }) as never

let store: object = {}
vi.stubGlobal("chrome", { storage: { local: { get: async () => store } } })
beforeEach(() => vi.clearAllMocks())

test("refused when the connected chain is another one", async () => {
  await expect(signAndSubmit(client("0xb"), account, reviewed("0xa"))).rejects.toThrow(WRONG_CHAIN)
  expect(siltSign).not.toHaveBeenCalled()
})

test("refused when a refreshed transaction is for another chain", async () => {
  prepareTx.mockResolvedValue(tx("0xb", 200))
  await expect(signAndSubmit(client("0xa", 200), account, reviewed("0xa"))).rejects.toThrow(
    WRONG_CHAIN
  )
  expect(prepareTx).toHaveBeenCalled()
  expect(siltSign).not.toHaveBeenCalled()
})

test("a site's request is refused on another chain than it asked for", async () => {
  prepareTx.mockResolvedValue(tx("0xa"))
  await expect(review(client("0xa"), account, {} as never, "", "0xb")).rejects.toThrow(WRONG_CHAIN)
  await expect(review(client("0xa"), account, {} as never, "", "0xA")).resolves.toBeTruthy()
})

test("WA-1: the signing step itself tells the recipient check whether this is mainnet", async () => {
  assertRecipientsCleared.mockRejectedValue(new Error("stopped here"))
  const told = async () => {
    await expect(signAndSubmit(client("0xA"), account, reviewed("0xA"))).rejects.toThrow("stopped")
    return assertRecipientsCleared.mock.lastCall?.[2].isMainnet
  }
  expect(await told()).toBe(false)
  store = { siltMainnet: { genesis: "0xb", sequence: 1, at: 0 } }
  expect(await told()).toBe(false)
  store = { siltMainnet: { genesis: "0xa", sequence: 1, at: 0 } }
  expect(await told()).toBe(true)
  store = {}
})
