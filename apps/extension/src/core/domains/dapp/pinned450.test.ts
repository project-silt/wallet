// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 (W7 W45-2): on Silt mainnet a site's call is signed only while its shape (call index and
// full argument type tree) is the one W7 reviewed. An upgrade that changes it gets it refused.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { gunzipSync } from "node:zlib"
import { callShapes } from "@common/callShape"
import { dappCallNames } from "@common/siltDapp"
import { REVIEWED_SHAPES, REVIEWED_SPEC } from "@common/siltReviewedShapes"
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
/** Every type id moved by `by`, and every doc dropped: nothing a call's shape depends on. */
function renumbered(r: Json, by: number): Json {
  const move = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(move)
    if (!x || typeof x !== "object") return x
    const o: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(x)) {
      if (k === "docs") continue
      if (["type", "bitStoreType", "bitOrderType"].includes(k) && typeof v === "number")
        o[k] = v + by
      else if (k === "tuple" && Array.isArray(v)) o[k] = v.map((n: number) => n + by)
      else o[k] = move(v)
    }
    return o
  }
  return {
    types: r.types.reverse().map((t) => ({ id: t.id + by, type: move(t.type) as never })),
  }
}

test("the reviewed table lists exactly the calls a site may ask for, at mainnet's spec", () => {
  expect(Object.keys(REVIEWED_SHAPES).sort()).toEqual(dappCallNames().sort())
  expect(REVIEWED_SPEC).toBe(info.specVersion)
  expect(info.genesis).toBe("0xfc468354dc4680cb4ecac348c5dadda3c8c133d4972b614541efe25a02127ff2")
})

test("mainnet spec 508's shapes are the reviewed ones", () => {
  const shapes = callShapes(MAINNET_REGISTRY, dappCallNames())
  for (const name of dappCallNames()) expect(REVIEWED_SHAPES[name], name).toContain(shapes[name])
})

test("type ids, docs and the registry's order don't change a shape", () => {
  const a = callShapes(MAINNET_REGISTRY, dappCallNames())
  const b = callShapes(JSON.stringify(renumbered(registry(), 1000)), dappCallNames())
  expect(b).toEqual(a)
})

test("a new pallet index, call index, argument type or variant does", () => {
  const base = callShapes(MAINNET_REGISTRY, ["Staking.set_payee", "OrderBook.cancel_offer"])
  const changed = (f: (r: Json) => void) => {
    const r = registry()
    f(r)
    return callShapes(JSON.stringify(r), ["Staking.set_payee", "OrderBook.cancel_offer"])
  }
  // Staking moves to another pallet index
  let c = changed((r) => {
    palletCall(r, "Staking").variant.index += 50
  })
  expect(c["Staking.set_payee"]).not.toBe(base["Staking.set_payee"])
  expect(c["OrderBook.cancel_offer"]).toBe(base["OrderBook.cancel_offer"])
  // set_payee gets another call index
  c = changed((r) => {
    const v = palletCall(r, "Staking").enum.def.variant.variants
    v.find((x: { name: string }) => x.name === "set_payee").index += 100
  })
  expect(c["Staking.set_payee"]).not.toBe(base["Staking.set_payee"])
  // RewardDestination gains a variant: a payee could now mean something new
  c = changed((r) => {
    const rd = byPath(r, "RewardDestination")
    expect(rd.length).toBeGreaterThan(0)
    for (const t of rd)
      t.type.def.variant.variants.push({ name: "Elsewhere", index: 9, fields: [] })
  })
  expect(c["Staking.set_payee"]).not.toBe(base["Staking.set_payee"])
  // a field of cancel_offer gets a different type (an existing one: u128)
  c = changed((r) => {
    const u128 = r.types.find((t) => t.type.def.primitive === "u128")!.id
    const v = palletCall(r, "OrderBook").enum.def.variant.variants
    const cancel = v.find((x: { name: string }) => x.name === "cancel_offer")
    expect(cancel.fields.length).toBeGreaterThan(0)
    cancel.fields[0].type = u128
  })
  expect(c["OrderBook.cancel_offer"]).not.toBe(base["OrderBook.cancel_offer"])
})

test("a call the chain doesn't have, or a recursive one, is handled", () => {
  const s = callShapes(MAINNET_REGISTRY, ["Nope.nothing", "Staking.nothing", "Utility.batch_all"])
  expect(s["Nope.nothing"]).toBeNull()
  expect(s["Staking.nothing"]).toBeNull()
  expect(s["Utility.batch_all"]).toMatch(/^0x[0-9a-f]{64}$/)
})

// ---- the wallet: a site's call on mainnet, before and after an "upgrade" ----
const GENESIS = info.genesis as string
const ORIGIN = "https://siltapp.io"
let chainRegistry = MAINNET_REGISTRY
let chainSpec = REVIEWED_SPEC
let rtSpec = REVIEWED_SPEC
/** the genesis the node reports */
let nodeGenesis = GENESIS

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
      method === "chain_getBlockHash"
        ? nodeGenesis
        : { specVersion: chainSpec, transactionVersion: 1 }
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
  nodeGenesis = GENESIS
  // a custom node on the genesis Lee signed: mainnet, whatever the setting is called
  store = {
    siltNetwork: { id: "custom", name: "Main", endpoint: "wss://node", genesis: GENESIS },
    siltMainnet: { genesis: GENESIS, sequence: 1, at: 0, noticed: true },
    siltSites: { [ORIGIN]: { origin: ORIGIN, accounts: ["5me"] } },
  }
})

test("mainnet, reviewed shape: the site's call goes to the wallet window", async () => {
  expect((await cancel()).event?.status).toBe("awaiting-approval")
  expect((await ask("capabilities")).result?.calls).toContain("OrderBook.cancel_offer")
})

test("mainnet after an upgrade that changed the call: refused, and not offered", async () => {
  upgraded()
  const said = await cancel()
  expect(said.result?.status).toBe("failed")
  expect(said.result?.error?.code).toBe("UnsupportedCall")
  expect(said.result?.error?.message).toMatch(/changed in a Silt upgrade/)
  const calls = (await ask("capabilities")).result?.calls ?? []
  expect(calls).not.toContain("OrderBook.cancel_offer")
  expect(calls).toContain("Staking.set_payee")
})

test("mainnet, an upgrade that left the call alone: still signed", async () => {
  // (the wallet keeps shapes per genesis and spec, as one spec has one metadata: a new number here)
  chainSpec = rtSpec = REVIEWED_SPEC + 2
  chainRegistry = JSON.stringify(renumbered(registry(), 7))
  const said = await cancel()
  expect(said.event?.status, JSON.stringify(said)).toBe("awaiting-approval")
})

test("the shapes must come from the runtime asked about: a mismatch is refused", async () => {
  rtSpec = REVIEWED_SPEC + 1
  const said = await cancel()
  expect(said.result?.status).toBe("failed")
  expect(said.result?.error?.code).toBe("ChainError")
})

test("not mainnet (another genesis): the site table as before", async () => {
  // a node on another chain (mainnet's own genesis is always pinned: W45-4)
  const other = `0x${"b".repeat(64)}`
  nodeGenesis = other
  store.siltNetwork = { id: "custom", name: "Other", endpoint: "wss://node", genesis: other }
  upgraded()
  const said = await ask("submit", {
    address: "5me",
    genesisHash: other,
    call: { pallet: "OrderBook", method: "cancel_offer", args: {} },
  })
  expect(said.event?.status).toBe("awaiting-approval")
})
