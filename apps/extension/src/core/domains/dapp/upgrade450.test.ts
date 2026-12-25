// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, W7 W45-3 and W45-4 (the harness is pinned450.test.ts's). W45-3: the wallet window gets
// the runtime spec a site's call was checked against, from the wallet, never from the page.
// W45-4: mainnet's genesis is built in, so a wallet that hasn't stored it is pinned too.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { MAINNET_GENESIS, REVIEWED_SPEC } from "@common/siltReviewedShapes"
import { beforeEach, expect, test, vi } from "vitest"
import { nodeCore } from "../../../ui/silt/chain/fixtures/runtime"

// ---- mainnet's own registry, spec 508 (fixtures/mainnet-508-metadata.*) ----
const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../ui/silt/chain/fixtures")
const info = JSON.parse(readFileSync(join(fixtures, "mainnet-508-metadata.json"), "utf8"))
const raw = gunzipSync(readFileSync(join(fixtures, "mainnet-508-metadata.scale.gz")))
const skip = [1, 2, 4][raw[1] & 3]
const mainnetRt = new (nodeCore().Runtime)(
  new Uint8Array(raw.subarray(1 + skip)),
  info.specVersion,
  info.transactionVersion,
  42
)
const MAINNET_REGISTRY: string = mainnetRt.registryJson()

// biome-ignore lint/suspicious/noExplicitAny: the test edits the raw registry JSON in place
type Json = { types: { id: number; type: Record<string, any> }[] }
const registry = () => JSON.parse(MAINNET_REGISTRY) as Json
const byPath = (r: Json, last: string) => r.types.filter((t) => t.type.path?.at(-1) === last)
const palletCall = (r: Json, pallet: string) => {
  const call = byPath(r, "RuntimeCall")[0].type.def.variant.variants.find(
    (v: { name: string }) => v.name === pallet
  )
  return { variant: call, enum: r.types.find((t) => t.id === call.fields[0].type)!.type }
}

// ---- the wallet: a site's call on mainnet, before and after an "upgrade" ----
const GENESIS = info.genesis as string
const ORIGIN = "https://siltapp.io"
let chainRegistry = MAINNET_REGISTRY
let chainSpec = REVIEWED_SPEC
let rtSpec = REVIEWED_SPEC

vi.mock("../../libs/WindowManager", () => ({ windowManager: { popupOpen: async () => 1 } }))
const account = { address: "5me", name: "Me", type: "keypair", curve: "silt-mldsa65" }
vi.mock("../keyring/store", () => ({
  keyringStore: { accounts$: { subscribe: () => {} }, getAccounts: async () => [account] },
}))
vi.mock("@common/log", () => ({ log: { error: vi.fn() } }))
vi.mock("@common/siltCore", () => ({ loadSiltCore: async () => ({}) }))
vi.mock("../../../ui/silt/chain/client", async (original) => ({
  ...(await original<object>()),
  SiltClient: class {
    runtime = async () => ({ specVersion: rtSpec, registryJson: () => chainRegistry })
    close() {}
  },
}))
class Socket {
  onopen = () => {}
  onmessage = (_: { data: string }) => {}
  constructor() {
    setTimeout(() => this.onopen())
  }
  send(text: string) {
    const method = JSON.parse(text).method
    const result =
      method === "chain_getBlockHash" ? GENESIS : { specVersion: chainSpec, transactionVersion: 1 }
    setTimeout(() => this.onmessage({ data: JSON.stringify({ id: 1, result }) }))
  }
  close() {}
}
let store: Record<string, unknown>
vi.stubGlobal("WebSocket", Socket)
vi.stubGlobal("chrome", {
  runtime: { id: "wallet" },
  storage: {
    onChanged: { addListener: () => {} },
    local: {
      get: async (k: string | string[]) =>
        structuredClone(Object.fromEntries([k].flat().map((x) => [x, store[x]]))),
      set: async (v: Record<string, unknown>) => Object.assign(store, structuredClone(v)),
    },
  },
})
const { dappService } = await import("./service")

type Status = {
  status?: string
  calls?: string[]
  error?: { code: string; message: string }
}
type Said = {
  id: number
  result?: Status
  event?: Status
  error?: { code: string; message: string }
}
async function ask(method: string, params?: unknown): Promise<Said> {
  const said: Said[] = []
  let send = (_: object) => {}
  dappService.handlePort({
    name: "silt-dapp",
    sender: { id: "wallet", tab: {}, frameId: 0, origin: ORIGIN, url: `${ORIGIN}/` },
    postMessage: (m: Said) => said.push(m),
    onDisconnect: { addListener: () => {} },
    onMessage: {
      addListener: (f: typeof send) => {
        send = f
      },
    },
  } as never)
  send({ id: 1, method, params })
  for (let i = 0; i < 100 && !said.length; i++) await new Promise((r) => setTimeout(r, 10))
  return said[0]
}
const cancel = () =>
  ask("submit", {
    address: "5me",
    genesisHash: GENESIS,
    call: { pallet: "OrderBook", method: "cancel_offer", args: {} },
  })
/** mainnet's registry after an upgrade that changed cancel_offer's argument */
function upgraded() {
  const r = registry()
  const u128 = r.types.find((t) => t.type.def.primitive === "u128")!.id
  const v = palletCall(r, "OrderBook").enum.def.variant.variants
  v.find((x: { name: string }) => x.name === "cancel_offer").fields[0].type = u128
  chainRegistry = JSON.stringify(r)
  chainSpec = rtSpec = REVIEWED_SPEC + 1
}

beforeEach(() => {
  chainRegistry = MAINNET_REGISTRY
  chainSpec = rtSpec = REVIEWED_SPEC
  // a custom node on the genesis Lee signed: mainnet, whatever the setting is called
  store = {
    siltNetwork: { id: "custom", name: "Main", endpoint: "wss://node", genesis: GENESIS },
    siltMainnet: { genesis: GENESIS, sequence: 1, at: 0, noticed: true },
    siltSites: { [ORIGIN]: { origin: ORIGIN, accounts: ["5me"] } },
  }
})

test("W45-4: mainnet's genesis is built in", () => {
  expect(MAINNET_GENESIS).toBe(info.genesis)
})

test("W45-4: a node on mainnet's genesis is pinned with nothing stored about mainnet", async () => {
  store = {
    siltNetwork: { id: "custom", name: "Main", endpoint: "wss://node", genesis: GENESIS },
    siltSites: { [ORIGIN]: { origin: ORIGIN, accounts: ["5me"] } },
  }
  upgraded()
  const said = await cancel()
  expect(said.result?.status).toBe("failed")
  expect(said.result?.error?.code).toBe("UnsupportedCall")
})

test("W45-3: the queued request carries the spec the wallet checked, not the page's", async () => {
  const said = await ask("submit", {
    address: "5me",
    genesisHash: GENESIS,
    call: { pallet: "OrderBook", method: "cancel_offer", args: {} },
    checkedSpec: 1,
  })
  expect(said.event?.status).toBe("awaiting-approval")
  const view = dappService.requests$.value.at(-1) as { request: { checkedSpec: number } }
  expect(view.request.checkedSpec).toBe(REVIEWED_SPEC)
})

test("W45-4: mainnet's genesis with a different stored record is still pinned", async () => {
  // the scenario pinned450's "another genesis" test used before W45-4
  store.siltMainnet = { genesis: `0x${"b".repeat(64)}`, sequence: 1, at: 0, noticed: true }
  upgraded()
  const said = await cancel()
  expect(said.result?.status).toBe("failed")
  expect(said.result?.error?.code).toBe("UnsupportedCall")
})
