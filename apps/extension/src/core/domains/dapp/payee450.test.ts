// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, W7's 4.4.4 nit: a site's set_payee or bond with no payee at all is BadArgs, refused
// before any window opens, rather than left to fail when it is encoded. The harness is
// registerHotkey443.test.ts's (service.test.ts's).
import type { TxStatus } from "@common/siltDapp"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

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

afterEach(() => disconnect?.())

beforeEach(() => {
  chain = { finalized: 0, blocks: {}, ok: true }
  store = {
    siltNetwork: { id: "custom", name: "Net", endpoint: "wss://node", genesis: GENESIS },
    siltSites: { [ORIGIN]: { origin: ORIGIN, accounts: ["5me"] } },
  }
})

import { advancedRefusal } from "@common/siltAdvanced"
import { SITE_PAYEE_TEXT, sitePayeeAllowed } from "@common/siltDapp"

test("no payee is not allowed; Staked and Stash still are", () => {
  expect(sitePayeeAllowed(undefined)).toBe(false)
  expect(sitePayeeAllowed(null)).toBe(false)
  expect(sitePayeeAllowed("Staked")).toBe(true)
  expect(sitePayeeAllowed("Stash")).toBe(true)
})

test.each([
  ["set_payee", {}],
  ["bond", { value: "1000000000" }],
])("%s with no payee from a site: BadArgs before any window opens", async (method, args) => {
  const before = dappService.requests$.value.length
  const got = await asks({ pallet: "Staking", method, args })
  expect(got.at(-1)).toMatchObject({
    status: "failed",
    error: { code: "BadArgs", message: SITE_PAYEE_TEXT },
  })
  expect(dappService.requests$.value.length).toBe(before)
})

test("developer mode refuses it too", async () => {
  const { nposRuntime } = await import("../../../ui/silt/chain/fixtures/runtime")
  const TESTNET_REGISTRY: string = nposRuntime("testnet-502").registryJson()
  expect(
    advancedRefusal(TESTNET_REGISTRY, { pallet: "Staking", method: "set_payee", args: {} })
  ).toBe(SITE_PAYEE_TEXT)
})
