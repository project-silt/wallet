// SPDX-License-Identifier: GPL-3.0-or-later
// 4.4.3 (f): a site can't register a subnet whose owner hotkey is the signing account. The
// harness is service.test.ts's.
import type { TxStatus } from "@common/siltDapp"
import { beforeEach, expect, test, vi } from "vitest"

const GENESIS = `0x${"a".repeat(64)}`
const ORIGIN = "https://siltapp.io"
vi.mock("../../libs/WindowManager", () => ({
  windowManager: {
    popupOpen: async () => 1,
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
const { dappService } = await import("./service")

const tick = () => new Promise((r) => setTimeout(r, 30))
let heard: TxStatus[]
let disconnect: () => void
/** A site asks to sign `call` from 5me; returns what it heard. */
async function asks(call: object) {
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
  send({ id: 1, method: "submit", params: { address: "5me", genesisHash: GENESIS, call } })
  await tick()
  return heard
}

beforeEach(() => {
  chain = { finalized: 0, blocks: {}, ok: true }
  store = {
    siltNetwork: { id: "custom", name: "Net", endpoint: "wss://node", genesis: GENESIS },
    siltSites: { [ORIGIN]: { origin: ORIGIN, accounts: ["5me"] } },
  }
})

const register = (hotkey: string) => ({
  pallet: "SubtensorModule",
  method: "register_network",
  args: { hotkey },
})

test("its own account as the owner hotkey: refused before any window opens", async () => {
  const before = dappService.requests$.value.length
  const got = await asks(register("5me"))
  expect(got.at(-1)).toMatchObject({
    status: "failed",
    error: {
      code: "BadArgs",
      message:
        "Use a separate hotkey. Your main account should never be the hotkey, because hotkeys run on servers.",
    },
  })
  expect(dappService.requests$.value.length).toBe(before)
  disconnect()
})

test("another account as the owner hotkey: asked for approval as before", async () => {
  const got = await asks(register("5server"))
  expect(got.at(-1)?.status).toBe("awaiting-approval")
  expect(dappService.requests$.value.at(-1)).toMatchObject({ kind: "submit" })
  disconnect()
})

// W7 W443-2 (4.4.3): a site may send staking rewards only to the stake or the staking account
const payee = (method: string, payee: unknown) => ({
  pallet: "Staking",
  method,
  args: method === "bond" ? { value: "1000000000", payee } : { payee },
})
const SITE_PAYEE =
  "Sites can only send staking rewards to your stake or to this account. To send them somewhere else, choose it in Silt Wallet."

test.each([
  ["set_payee", { Account: "5Other" }],
  ["set_payee", "None"],
  ["set_payee", "Controller"],
  ["set_payee", { Staked: null, Account: "5Other" }],
  ["bond", { Account: "5Other" }],
  ["bond", "None"],
])("%s with payee %j from a site: refused before any window opens", async (method, p) => {
  const before = dappService.requests$.value.length
  const got = await asks(payee(method, p))
  expect(got.at(-1)).toMatchObject({
    status: "failed",
    error: { code: "BadArgs", message: SITE_PAYEE },
  })
  expect(dappService.requests$.value.length).toBe(before)
})

test.each([
  ["set_payee", "Staked"],
  ["set_payee", "Stash"],
  ["set_payee", { Staked: null }],
  ["bond", "Staked"],
])("%s with payee %j from a site: goes to the approval window", async (method, p) => {
  const got = await asks(payee(method, p))
  expect(got.at(-1)).toMatchObject({ status: "awaiting-approval" })
})
