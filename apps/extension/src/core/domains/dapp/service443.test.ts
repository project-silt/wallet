// SPDX-License-Identifier: GPL-3.0-or-later
// 4.4.3 (l): a site whose request window was closed after Approve hears in-block as soon as the
// transaction goes through in a block, not only with final. The harness is service.test.ts's,
// with a best-chain head above the final one.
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
let chain: {
  finalized: number
  best?: number
  blocks: Record<number, string[]>
  ok: boolean | Record<number, boolean>
}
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
      method === "chain_getHeader"
        ? { number: `0x${(chain.best ?? chain.finalized).toString(16)}` }
        : method === "chain_getBlockHash"
          ? `0x${a}`
          : { block: { extrinsics: chain.blocks[Number(String(a).slice(2))] ?? [] } }
    outcomeIn = async (blockHash: string, _: string, hash: string) => {
      const n = Number(blockHash.slice(2))
      const ok = typeof chain.ok === "boolean" ? chain.ok : (chain.ok[n] ?? true)
      return { hash, blockHash, blockNumber: n, ok, error: ok ? undefined : "Too low", events: [] }
    }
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
const { dappService } = await import("./service")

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

/** Closed right after Approve, and no wallet page is opened again: only the note is left. */
const closedAndAlone = async (pass: (ms: number) => Promise<unknown>) => {
  const asked = ask()
  await pass(100)
  const id = await asked
  approve(id)
  const note = { hash: HASH, request: id, from: 5, until: 68 }
  store = { ...store, ...entry(id, "pending"), siltSent: { [`${GENESIS}:5me`]: note } }
  closeWindow()
  await pass(100)
}

const timed = (f: (pass: (ms: number) => Promise<unknown>) => Promise<void>) => async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "Date"] })
  try {
    await f((ms) => vi.advanceTimersByTimeAsync(ms))
  } finally {
    disconnect()
    vi.useRealTimers()
  }
}

test(
  "in a block that isn't final yet: the site hears in-block right away, then final once",
  timed(async (pass) => {
    chain = { finalized: 4, best: 8, blocks: { 8: [XT] }, ok: true }
    await closedAndAlone(pass)
    expect(names().slice(-2)).toEqual(["submitted", "in-block"])
    expect(heard.at(-1)).toMatchObject({ status: "in-block", blockNumber: 8, txHash: HASH })
    chain = { ...chain, finalized: 9, best: 9 }
    await pass(5_000)
    expect(names().slice(-3)).toEqual(["submitted", "in-block", "final"])
    expect(heard.at(-1)).toMatchObject({ status: "final", blockNumber: 8 })
  })
)

test(
  "seen before any block is final, within one look (about 3 s)",
  timed(async (pass) => {
    chain = { finalized: 4, best: 4, blocks: {}, ok: true }
    await closedAndAlone(pass)
    expect(heard.at(-1)?.status).toBe("submitted")
    chain = { finalized: 4, best: 6, blocks: { 6: [XT] }, ok: true }
    await pass(3_100)
    expect(heard.at(-1)).toMatchObject({ status: "in-block", blockNumber: 6 })
    expect(names()).not.toContain("final")
  })
)

test(
  "failed in a block that isn't final: nothing until it is final, then only failed",
  timed(async (pass) => {
    chain = { finalized: 4, best: 8, blocks: { 8: [XT] }, ok: false }
    await closedAndAlone(pass)
    await pass(5_000)
    expect(heard.at(-1)?.status).toBe("submitted")
    chain = { ...chain, finalized: 9 }
    await pass(5_000)
    expect(names().slice(-2)).toEqual(["submitted", "failed"])
  })
)

test(
  "its block is replaced and it is in the next one: in-block is said once, final there",
  timed(async (pass) => {
    chain = { finalized: 4, best: 7, blocks: { 7: [XT] }, ok: true }
    await closedAndAlone(pass)
    expect(heard.at(-1)).toMatchObject({ status: "in-block", blockNumber: 7 })
    chain = { finalized: 9, best: 9, blocks: { 8: [XT] }, ok: true }
    await pass(5_000)
    expect(names().filter((n) => n === "in-block")).toHaveLength(1)
    expect(heard.at(-1)).toMatchObject({ status: "final", blockNumber: 8 })
  })
)

test(
  "a site that saw in-block from the window doesn't hear it twice",
  timed(async (pass) => {
    chain = { finalized: 4, best: 8, blocks: { 5: [XT] }, ok: true }
    const asked = ask()
    await pass(100)
    const id = await asked
    approve(id)
    dappService.status(id, {
      id,
      status: "in-block",
      txHash: HASH,
      blockHash: "0x5",
      blockNumber: 5,
    })
    await pass(100)
    chain = { ...chain, finalized: 9 }
    await pass(5_000)
    expect(names().filter((n) => n === "in-block")).toHaveLength(1)
    expect(heard.at(-1)?.status).toBe("final")
  })
)
