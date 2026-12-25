// SPDX-License-Identifier: GPL-3.0-or-later
// What a site hears when the request window closes. After Approve the payment may be out, so it
// never hears an error unless the wallet knows that nothing was paid (W7).
import type { TxStatus } from "@common/siltDapp"
import { blake2b } from "@noble/hashes/blake2.js"
import { beforeEach, expect, test, vi } from "vitest"
import { fromHex, toHex } from "../../../ui/silt/chain/client"

const GENESIS = `0x${"a".repeat(64)}`
const ORIGIN = "https://siltapp.io"
let closeWindow = () => {}
vi.mock("../../libs/WindowManager", () => ({
  windowManager: {
    popupOpen: async (_: string, onClose: () => void) => {
      closeWindow = onClose
      return 1
    },
  },
}))
const account = { address: "5me", name: "Me", type: "keypair", curve: "silt-mldsa65" }
vi.mock("../keyring/store", () => ({
  keyringStore: { accounts$: { subscribe: () => {} }, getAccounts: async () => [account] },
}))
vi.mock("@common/log", () => ({ log: { error: vi.fn() } }))

vi.mock("@common/siltCore", () => ({ loadSiltCore: async () => ({}) }))
/** the final chain: which block holds the transaction, and how it went there */
let chain: { finalized: number; blocks: Record<number, string[]>; ok: boolean }
vi.mock("../../../ui/silt/chain/client", async (original) => ({
  ...(await original<object>()),
  SiltClient: class {
    endpoint: string
    constructor(endpoint: string) {
      this.endpoint = endpoint
    }
    genesisHash = async () => (this.endpoint === "wss://another" ? "0xother" : GENESIS)
    finalizedNumber = async () => chain.finalized
    call = async (method: string, [a]: [number | string]) =>
      method === "chain_getBlockHash"
        ? `0x${a}`
        : { block: { extrinsics: chain.blocks[Number(String(a).slice(2))] ?? [] } }
    outcomeIn = async (blockHash: string, _: string, hash: string) => ({
      hash,
      blockHash,
      blockNumber: Number(blockHash.slice(2)),
      ok: chain.ok,
      error: chain.ok ? undefined : "Too low",
      events: [],
    })
    close() {}
  },
}))

const answers: Record<string, unknown> = {
  chain_getBlockHash: GENESIS,
  state_getRuntimeVersion: { specVersion: 1 },
}
class Socket {
  onopen = () => {}
  onmessage = (_: { data: string }) => {}
  constructor() {
    setTimeout(() => this.onopen())
  }
  send(text: string) {
    setTimeout(() =>
      this.onmessage({ data: JSON.stringify({ id: 1, result: answers[JSON.parse(text).method] }) })
    )
  }
  close() {}
}

let store: Record<string, unknown>
const changed: ((c: object, area: string) => void)[] = []
const set = (v: Record<string, unknown>) => {
  Object.assign(store, v)
  for (const f of changed) f(v, "local")
}
vi.stubGlobal("WebSocket", Socket)
vi.stubGlobal("chrome", {
  runtime: { id: "wallet" },
  storage: {
    onChanged: { addListener: (f: (typeof changed)[number]) => changed.push(f) },
    local: {
      get: async (k: string | string[]) =>
        structuredClone(Object.fromEntries([k].flat().map((x) => [x, store[x]]))),
      set: async (v: Record<string, unknown>) => {
        await new Promise((r) => setTimeout(r))
        set(structuredClone(v))
      },
    },
  },
})
const { dappService, revokeSite, setSiteAccounts } = await import("./service")

const XT = "0x0102"
const HASH = toHex(blake2b(fromHex(XT), { dkLen: 32 }))
const tick = () => new Promise((r) => setTimeout(r, 30))
let heard: TxStatus[]
let disconnect: () => void
/** A site asks for a transaction; returns the request's id. */
async function ask() {
  let send = (_: object) => {}
  heard = []
  dappService.handlePort({
    name: "silt-dapp",
    sender: { id: "wallet", tab: {}, frameId: 0, origin: ORIGIN, url: `${ORIGIN}/` },
    postMessage: (m: { event?: TxStatus; result?: TxStatus }) => {
      heard.push((m.event ?? m.result) as TxStatus)
    },
    onDisconnect: {
      addListener: (f: () => void) => {
        disconnect = f
      },
    },
    onMessage: {
      addListener: (f: typeof send) => {
        send = f
      },
    },
  } as never)
  const call = { pallet: "OrderBook", method: "cancel_offer", args: {} }
  send({ id: 1, method: "submit", params: { address: "5me", genesisHash: GENESIS, call } })
  await tick()
  const id = dappService.requests$.value[0].id
  dappService.markShown(id)
  return id
}
const approve = (id: string) => dappService.status(id, { id, status: "awaiting-approval" })
const entry = (request: string, status: string, more = {}) => ({
  siltActivity: { "5me": [{ hash: HASH, status, request, ...more }] },
})
const names = () => heard.map((s) => s.status)

beforeEach(() => {
  chain = { finalized: 0, blocks: {}, ok: true }
  store = {
    siltNetwork: { id: "custom", name: "Net", endpoint: "wss://node", genesis: GENESIS },
    siltSites: { [ORIGIN]: { origin: ORIGIN, accounts: ["5me"] } },
  }
})

test("closed without approving: rejected", async () => {
  await ask()
  closeWindow()
  await tick()
  expect(heard.at(-1)).toMatchObject({ status: "rejected", error: { code: "Rejected" } })
  expect(heard.at(-1)?.txHash).toBeUndefined()
})

test("closed after sending: stays sent, and no new window shows it again", async () => {
  const id = await ask()
  approve(id)
  dappService.status(id, { id, status: "submitted", txHash: HASH })
  store = { ...store, ...entry(id, "pending") }
  closeWindow()
  await tick()
  expect(heard.at(-1)).toMatchObject({ status: "submitted", txHash: HASH })
  expect(heard.some((s) => s.error)).toBe(false)
  expect(dappService.requests$.value).toEqual([])
  set(entry(id, "unread", { blockNumber: 5 }))
  await tick()
  expect(heard.at(-1)?.status).toBe("submitted")
  disconnect()
})

test("closed between sending and saying so: the site still hears that it was sent", async () => {
  const id = await ask()
  approve(id)
  store = { ...store, ...entry(id, "pending") }
  closeWindow()
  await tick()
  expect(heard.at(-1)).toMatchObject({ status: "submitted", txHash: HASH })
  expect(names()).not.toContain("rejected")
  chain = { finalized: 5, blocks: { 5: [XT] }, ok: false }
  set(entry(id, "failed", { error: "Too low", blockNumber: 5, blockHash: "0x5" }))
  await tick()
  expect(heard.at(-1)).toMatchObject({ status: "failed", error: { message: "Too low" } })
})

test("SD-2: approved, but another payment was waiting: rejected, without that one's hash", async () => {
  approve(await ask())
  store = { ...store, ...entry("another request", "pending") }
  closeWindow()
  await tick()
  expect(heard.at(-1)?.status).toBe("rejected")
  expect(heard.some((s) => s.txHash)).toBe(false)
})

test("later found in a block, then final", async () => {
  const id = await ask()
  approve(id)
  dappService.status(id, { id, status: "submitted", txHash: HASH })
  closeWindow()
  chain = { finalized: 5, blocks: { 5: [XT] }, ok: true }
  set(entry(id, "in-block", { blockNumber: 5, blockHash: "0x5" }))
  await tick()
  expect(names().slice(-2)).toEqual(["in-block", "final"])
})

test("expired: dropped, because nothing was paid", async () => {
  const id = await ask()
  approve(id)
  dappService.status(id, { id, status: "submitted", txHash: HASH })
  closeWindow()
  set(entry(id, "expired"))
  await tick()
  expect(heard.at(-1)).toMatchObject({ status: "dropped", txHash: HASH })
})

/** The window saw it in block 5. */
const inBlock = async (status: "in-block" | "failed") => {
  const id = await ask()
  approve(id)
  dappService.status(id, { id, status, txHash: HASH, blockHash: "0x5", blockNumber: 5 })
  await tick()
}

test("SD-1: its block was replaced and it is in the next one: final there, never dropped", async () => {
  chain = { finalized: 7, blocks: { 5: ["0x0909"], 6: [XT] }, ok: true }
  await inBlock("in-block")
  expect(names()).not.toContain("dropped")
  expect(heard.at(-1)).toMatchObject({ status: "final", blockNumber: 6, txHash: HASH })
})

test("SD-1: failed in a block that was replaced, and fine in the final one: final", async () => {
  chain = { finalized: 7, blocks: { 6: [XT] }, ok: true }
  await inBlock("failed")
  expect(names()).not.toContain("failed")
  expect(heard.at(-1)).toMatchObject({ status: "final", blockNumber: 6 })
})

test("SD-1: failed is only said once its block is final", async () => {
  chain = { finalized: 4, blocks: { 5: [XT] }, ok: false }
  await inBlock("failed")
  expect(heard.at(-1)).toMatchObject({ status: "submitted", txHash: HASH, blockNumber: 5 })
  expect(heard.at(-1)?.error).toBeUndefined()
  disconnect()
})

test("SD-1: dropped only when no block of its whole era has it", async () => {
  chain = { finalized: 5 + 63, blocks: {}, ok: true }
  await inBlock("in-block")
  expect(heard.at(-1)?.status).toBe("in-block")
  disconnect()
  chain = { finalized: 5 + 64, blocks: {}, ok: true }
  await inBlock("in-block")
  expect(heard.at(-1)).toMatchObject({ status: "dropped", txHash: HASH })
})

test("SD-4: a request the background no longer has can't be approved", async () => {
  expect(() => approve("s1-gone")).toThrow("This request is gone")
})

/** Closed right after Approve, and no wallet page is opened again: only the note is left. */
const closedAndAlone = async () => {
  const id = await ask()
  approve(id)
  const note = { hash: HASH, request: id, from: 5, until: 68 }
  store = { ...store, ...entry(id, "pending"), siltSent: { [`${GENESIS}:5me`]: note } }
  closeWindow()
  await tick()
}

test("no wallet page is open: the site still hears in-block and final", async () => {
  chain = { finalized: 9, blocks: { 8: [XT] }, ok: true }
  await closedAndAlone()
  expect(names().slice(-3)).toEqual(["submitted", "in-block", "final"])
  expect(heard.at(-1)).toMatchObject({ blockNumber: 8, txHash: HASH })
})

test("no wallet page is open, and it failed: the site hears only failed", async () => {
  chain = { finalized: 9, blocks: { 8: [XT] }, ok: false }
  await closedAndAlone()
  expect(names().slice(-2)).toEqual(["submitted", "failed"])
})

test("no wallet page is open: dropped only after the last block it can be in", async () => {
  chain = { finalized: 67, blocks: {}, ok: true }
  await closedAndAlone()
  expect(heard.at(-1)?.status).toBe("submitted")
  disconnect()
  chain = { finalized: 68, blocks: {}, ok: true }
  await closedAndAlone()
  expect(heard.at(-1)).toMatchObject({ status: "dropped", txHash: HASH })
})

test("awaiting-approval is said once, when the site asks", async () => {
  approve(await ask())
  expect(names().filter((n) => n === "awaiting-approval")).toHaveLength(1)
})

test("SD-10: the network changes while it waits and comes back: the site hears the result", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "Date"] })
  try {
    const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
    const asked = ask()
    await pass(100)
    const id = await asked
    approve(id)
    const note = { hash: HASH, request: id, from: 5, until: 68 }
    const home = store.siltNetwork as object
    store = { ...store, ...entry(id, "pending"), siltSent: { [`${GENESIS}:5me`]: note } }
    chain = { finalized: 4, blocks: {}, ok: true }
    closeWindow()
    await pass(100)
    expect(heard.at(-1)?.status).toBe("submitted")
    // On another network, even for hours: nothing false, and it isn't forgotten.
    set({ siltNetwork: { ...home, endpoint: "wss://another", genesis: "0xother" } })
    chain = { finalized: 500, blocks: {}, ok: true }
    await pass(3 * 60 * 60_000)
    expect(heard.at(-1)?.status).toBe("submitted")
    chain = { finalized: 500, blocks: { 8: [XT] }, ok: true }
    set({ siltNetwork: home })
    await pass(2 * 60_000)
    expect(names().slice(-3)).toEqual(["submitted", "in-block", "final"])
  } finally {
    vi.useRealTimers()
  }
})

const sites = () => store.siltSites as Record<string, { accounts: string[] }>

test("forget all: every site goes, though they are forgotten at the same time", async () => {
  store.siltSites = { a: { accounts: [] }, b: { accounts: [] }, c: { accounts: [] } }
  await Promise.all(["a", "b"].map(revokeSite))
  expect(Object.keys(sites())).toEqual(["c"])
})

test("a site's accounts change in Settings: only the wallet's own, only on a connected site", async () => {
  await expect(setSiteAccounts(ORIGIN, ["5other"])).rejects.toThrow("Unknown account")
  await expect(setSiteAccounts("https://else", ["5me"])).rejects.toThrow("isn't connected")
  expect(sites()).toEqual({ [ORIGIN]: { origin: ORIGIN, accounts: ["5me"] } })
  await setSiteAccounts(ORIGIN, [])
  expect(sites()[ORIGIN].accounts).toEqual([])
})

test("a site whose accounts were taken away can't ask for a transaction, but can ask to connect", async () => {
  await setSiteAccounts(ORIGIN, [])
  const said: { id: number; result?: unknown }[] = []
  let send = (_: object) => {}
  dappService.handlePort({
    name: "silt-dapp",
    sender: { id: "wallet", tab: {}, frameId: 0, origin: ORIGIN, url: `${ORIGIN}/` },
    postMessage: (m: { id: number }) => said.push(m),
    onDisconnect: { addListener: () => {} },
    onMessage: {
      addListener: (f: typeof send) => {
        send = f
      },
    },
  } as never)
  const call = { pallet: "OrderBook", method: "cancel_offer", args: {} }
  send({ id: 1, method: "submit", params: { address: "5me", genesisHash: GENESIS, call } })
  await tick()
  expect(said[0].result).toMatchObject({ error: { code: "UnknownAccount" } })
  send({ id: 2, method: "enable", params: { name: "Silt" } })
  await tick()
  const asked = dappService.requests$.value.at(-1)
  expect(asked?.kind).toBe("connect")
  await dappService.approveConnect(asked!.id, ["5me"])
  expect(sites()[ORIGIN].accounts).toEqual(["5me"])
  expect(said.at(-1)).toMatchObject({ id: 2, result: true })
})
