// SPDX-License-Identifier: GPL-3.0-or-later
// A transaction succeeded or failed only if its own events say so (audit RS-5). The real
// outcomeIn and settle, with real runtime metadata; only the node's answers are stand-ins.
import { beforeEach, expect, test, vi } from "vitest"
import type { Sent } from "../settings"
import { settle } from "../submit"
import { SiltClient } from "./client"
import { nposRuntime } from "./fixtures/runtime"

vi.mock("../../api", () => ({ api: {} }))

const XT = "0x0707"
const HASH = "0x0909"
const BLOCK = "0xb1"
const at = (index: number) => `00${index.toString(16).padStart(2, "0")}000000`
// System events: pallet 0, then the event, its DispatchInfo of zeros, and no topics.
const success = (index: number) => `${at(index)}00000000000000`
/** BadOrigin */
const failure = (index: number) => `${at(index)}0001020000000000`
const events = (...records: string[]) =>
  `0x${(records.length * 4).toString(16).padStart(2, "0")}${records.join("")}`

function node(rawEvents: string | null, extrinsics = ["0x0101", XT], finalized = 100) {
  const c = Object.create(SiltClient.prototype)
  const rt = nposRuntime()
  c.runtime = async () => rt
  c.genesisHash = async () => "0xa"
  c.bestNumber = async () => 100
  c.finalizedNumber = async () => finalized
  c.call = async (method: string) => {
    if (method === "chain_getBlockHash") return BLOCK
    if (method === "chain_getBlock") return { block: { header: { number: "0x64" }, extrinsics } }
    if (method === "state_getStorage") return rawEvents
    throw new Error(method)
  }
  return c as SiltClient
}
const read = (c: SiltClient) => c.outcomeIn(BLOCK, XT, HASH)

const sent: Sent = {
  hash: HASH,
  xt: XT,
  signer: "5me",
  genesis: "0xa",
  title: "Send",
  from: 100,
  until: 100,
}
let store: Record<string, unknown>
beforeEach(() => {
  store = { siltSent: { "0xa:5me": sent } }
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: async (k: string) => structuredClone({ [k]: store[k] }),
        set: async (v: object) => void Object.assign(store, structuredClone(v)),
      },
    },
  })
  vi.stubGlobal("navigator", { locks: { request: (_: string, f: () => unknown) => f() } })
})

test("its own success or failure event decides", async () => {
  expect(await read(node(events(failure(0), success(1))))).toMatchObject({
    ok: true,
    blockNumber: 100,
  })
  const failed = await read(node(events(success(0), failure(1))))
  expect(failed.ok).toBe(false)
  expect(failed.error).toMatch("BadOrigin")
})

test("a pallet's error is shown in its own words, with its name", async () => {
  // Module { index: 5 (Balances), error: 1 }
  const module = `${at(1)}00010305010000000000000000`
  const { error } = await read(node(events(module)))
  expect(error).toBe("Account liquidity restrictions prevent withdrawal. (LiquidityRestrictions)")
})

test("no events, or only those of others: rejected, not a success", async () => {
  await expect(read(node(null))).rejects.toThrow("can't be read")
  await expect(read(node(events(success(0))))).rejects.toThrow("can't be read")
  await expect(read(node(events(failure(0))))).rejects.toThrow("can't be read")
})

test("not in the block: rejected, not a failed payment", async () => {
  await expect(read(node(events(success(0)), ["0x0101"]))).rejects.toThrow("isn't in this block")
})

test("a block without its events: looked at again while recent, then 'unread'", async () => {
  await expect(settle(node(null, undefined, 99), sent)).rejects.toThrow("can't be read")
  expect(store.siltActivity).toBeUndefined()
  expect(await settle(node(null), sent)).toMatchObject({ status: "unread", blockNumber: 100 })
  expect(store.siltActivity).toMatchObject({ "5me": [{ hash: HASH, status: "unread" }] })
})
