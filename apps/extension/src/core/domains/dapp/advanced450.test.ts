// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 diff 03: developer calls (calls with no screen of their own). Only on the Silt testnet, by
// the wallet's own node's genesis, with Subnet developer mode and the site's own switch both on;
// never a call that carries opaque or encrypted data, nor one nested more than one level (W7 DEV-1).
import { ADVANCED_NOT_ALLOWED, advancedRefusal, TESTNET_GENESIS } from "@common/siltAdvanced"
import { MAINNET_GENESIS } from "@common/siltReviewedShapes"
import { beforeEach, expect, test, vi } from "vitest"
import { nposRuntime } from "../../../ui/silt/chain/fixtures/runtime"

const testnetRt = nposRuntime("testnet-502")
const TESTNET_REGISTRY: string = testnetRt.registryJson()
const SPEC = 502
// biome-ignore lint/suspicious/noExplicitAny: the test edits the raw registry JSON in place
type Json = { types: { id: number; type: Record<string, any> }[] }
const registry = () => JSON.parse(TESTNET_REGISTRY) as Json
const callOf = (r: Json, pallet: string, method: string) => {
  const rc = r.types.find((t) => t.type.path?.at(-1) === "RuntimeCall")!
  const p = rc.type.def.variant.variants.find((v: { name: string }) => v.name === pallet)
  const e = r.types.find((t) => t.id === p.fields[0].type)!.type
  return { rc, fn: e.def.variant.variants.find((v: { name: string }) => v.name === method) }
}

const remark = { pallet: "System", method: "remark", args: { remark: "0x01" } }
const batch = (...calls: unknown[]) => ({ pallet: "Utility", method: "batch_all", args: { calls } })

// ---- the policy, against the testnet's own types ----

test("the testnet fixture is the testnet the wallet knows", () => {
  expect(TESTNET_GENESIS).toBe("0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534")
})

test("allowed: a remark, a call in an allowed pallet, a one-level batch of them", () => {
  const set = {
    pallet: "Commitments",
    method: "set_commitment",
    args: { netuid: 1, info: { fields: [] } },
  }
  expect(advancedRefusal(TESTNET_REGISTRY, remark)).toBeNull()
  expect(advancedRefusal(TESTNET_REGISTRY, set)).toBeNull()
  expect(advancedRefusal(TESTNET_REGISTRY, batch(remark, set))).toBeNull()
})

test("refused: other pallets, denied calls, sudo_ and force_, calls the chain lacks", () => {
  const why = (pallet: string, method: string) =>
    advancedRefusal(TESTNET_REGISTRY, { pallet, method, args: {} })
  expect(why("Balances", "transfer_keep_alive")).toMatch(/doesn't sign Balances calls/)
  expect(why("Proxy", "add_proxy")).toMatch(/doesn't sign Proxy calls/)
  expect(why("MevShield", "submit_encrypted")).toMatch(/doesn't sign MevShield calls/)
  expect(why("Utility", "as_derivative")).toMatch(/doesn't sign Utility calls/)
  expect(why("System", "set_code")).toMatch(/doesn't sign System calls/)
  expect(why("SubtensorModule", "transfer_stake")).toMatch(
    /doesn't sign SubtensorModule.transfer_stake/
  )
  expect(why("SubtensorModule", "swap_hotkey")).toMatch(/doesn't sign/)
  expect(why("SubtensorModule", "lock_stake")).toMatch(/doesn't sign/)
  expect(why("Staking", "force_new_era")).toMatch(/doesn't sign/)
  expect(why("Staking", "nope")).toMatch(/has no Staking.nope/)
})

test("fail-first: an opaque or encrypted argument is refused by its type", () => {
  const r = registry()
  callOf(r, "System", "remark").fn.fields[0].typeName = "BoundedVec<u8, MaxEncryptedCallSize>"
  expect(advancedRefusal(JSON.stringify(r), remark)).toMatch(/can't read \(remark\)/)
  const r2 = registry()
  // an argument whose type is named as opaque somewhere inside
  const bytes = callOf(r2, "System", "remark").fn.fields[0].type
  r2.types.find((t) => t.id === bytes)!.type.path = ["sp_runtime", "OpaqueExtrinsic"]
  expect(advancedRefusal(JSON.stringify(r2), remark)).toMatch(/can't read/)
})

test("a call in an allowed pallet that carries another call is refused", () => {
  const r = registry()
  const { rc, fn } = callOf(r, "Commitments", "set_commitment")
  fn.fields[0].type = rc.id
  const set = { pallet: "Commitments", method: "set_commitment", args: { netuid: 1, info: {} } }
  expect(advancedRefusal(JSON.stringify(r), set)).toMatch(/carries another call/)
})

test("fail-first: a call nested two deep is refused", () => {
  const two = batch({ pallet: "Utility", method: "batch", args: { calls: [remark] } })
  expect(advancedRefusal(TESTNET_REGISTRY, two)).toMatch(/inside a batch can't carry calls/)
  expect(advancedRefusal(TESTNET_REGISTRY, batch())).toMatch(/no calls/)
  expect(
    advancedRefusal(TESTNET_REGISTRY, batch({ pallet: "Balances", method: "x", args: {} }))
  ).not.toBeNull()
})

test("the payee rule holds in developer calls, inside a batch too", () => {
  const payee = { pallet: "Staking", method: "set_payee", args: { payee: { Account: "5x" } } }
  expect(advancedRefusal(TESTNET_REGISTRY, payee)).toMatch(/Sites can only send staking rewards/)
  expect(advancedRefusal(TESTNET_REGISTRY, batch(remark, payee))).toMatch(/Sites can only/)
  const staked = { pallet: "Staking", method: "set_payee", args: { payee: "Staked" } }
  expect(advancedRefusal(TESTNET_REGISTRY, staked)).toBeNull()
})

// ---- the wallet ----
// a site on the allow-list (Silt Console waits for 4.5.1: Lee, Dec 22)
const ORIGIN = "https://testnet.siltapp.io"
let nodeGenesis = TESTNET_GENESIS
let chainRegistry = TESTNET_REGISTRY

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
    runtime = async () => ({ specVersion: SPEC, registryJson: () => chainRegistry })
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
      method === "chain_getBlockHash" ? nodeGenesis : { specVersion: SPEC, transactionVersion: 3 }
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
  advanced?: boolean
  error?: { code: string; message: string }
}
type Said = { id: number; result?: Status; event?: Status; error?: { code: string } }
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
const submit = (call: unknown, advanced: unknown = true) =>
  ask("submit", { address: "5me", genesisHash: nodeGenesis, call, advanced })
const refusedWith = async (code: string, call: unknown = remark) => {
  const said = await submit(call)
  expect(said.result?.status).toBe("failed")
  expect(said.result?.error?.code).toBe(code)
  return said.result?.error?.message ?? ""
}
const capabilitiesAdvanced = async () =>
  ((await ask("capabilities")).result as { advanced?: boolean } | undefined)?.advanced

/** testnet, Subnet developer mode on, this site's switch on */
const allOn = () => {
  nodeGenesis = TESTNET_GENESIS
  chainRegistry = TESTNET_REGISTRY
  store = {
    siltNetwork: {
      id: "custom",
      name: "Testnet",
      endpoint: "wss://node",
      genesis: TESTNET_GENESIS,
    },
    settings: { subnetDeveloperMode: true },
    siltSites: { [ORIGIN]: { origin: ORIGIN, accounts: ["5me"], advanced: true } },
  }
}
beforeEach(allOn)

test("all on: a developer call goes to the wallet window, marked as one", async () => {
  expect((await submit(remark)).event?.status).toBe("awaiting-approval")
  const view = dappService.requests$.value.at(-1) as { request: { advanced: boolean } }
  expect(view.request.advanced).toBe(true)
  expect(await capabilitiesAdvanced()).toBe(true)
})

test("fail-first: mainnet's genesis: AdvancedNotAllowed, and advanced is false", async () => {
  nodeGenesis = MAINNET_GENESIS
  store.siltNetwork = {
    id: "custom",
    name: "Main",
    endpoint: "wss://node",
    genesis: MAINNET_GENESIS,
  }
  const message = await refusedWith("AdvancedNotAllowed")
  expect(message).toBe(ADVANCED_NOT_ALLOWED)
  expect(await capabilitiesAdvanced()).toBe(false)
})

test("fail-first: an unknown chain: AdvancedNotAllowed", async () => {
  nodeGenesis = `0x${"c".repeat(64)}`
  store.siltNetwork = { id: "custom", name: "Local", endpoint: "wss://node", genesis: nodeGenesis }
  await refusedWith("AdvancedNotAllowed")
  expect(await capabilitiesAdvanced()).toBe(false)
})

test("fail-first: Subnet developer mode off: AdvancedNotAllowed", async () => {
  store.settings = { subnetDeveloperMode: false }
  await refusedWith("AdvancedNotAllowed")
  expect(await capabilitiesAdvanced()).toBe(false)
  store.settings = undefined
  await refusedWith("AdvancedNotAllowed")
})

test("fail-first: the site's switch off: AdvancedNotAllowed", async () => {
  store.siltSites = { [ORIGIN]: { origin: ORIGIN, accounts: ["5me"] } }
  await refusedWith("AdvancedNotAllowed")
  expect(await capabilitiesAdvanced()).toBe(false)
  store.siltSites = { [ORIGIN]: { origin: ORIGIN, accounts: ["5me"], advanced: "yes" } }
  await refusedWith("AdvancedNotAllowed")
})

test("AdvancedNotAllowed never says how to turn it on", () => {
  expect(ADVANCED_NOT_ALLOWED).not.toMatch(/setting|developer mode|turn|enable|switch/i)
})

test("fail-first: an opaque argument: refused before any window", async () => {
  const r = registry()
  callOf(r, "System", "remark").fn.fields[0].typeName = "BoundedVec<u8, MaxEncryptedCarrier>"
  chainRegistry = JSON.stringify(r)
  // a registry change comes with a new runtime: here, one the wallet hasn't read yet
  store.siltNetwork = {
    id: "custom",
    name: "Testnet",
    endpoint: "wss://node2",
    genesis: TESTNET_GENESIS,
  }
  expect(await refusedWith("UnsupportedCall")).toMatch(/can't read/)
})

test("fail-first: a call nested two deep: refused before any window", async () => {
  const two = batch({ pallet: "Utility", method: "batch", args: { calls: [remark] } })
  expect(await refusedWith("UnsupportedCall", two)).toMatch(/inside a batch/)
})

test("a denied call, and the payee rule, through the wallet", async () => {
  const stake = { pallet: "SubtensorModule", method: "transfer_stake", args: {} }
  expect(await refusedWith("UnsupportedCall", stake)).toMatch(/doesn't sign/)
  const payee = { pallet: "Staking", method: "set_payee", args: { payee: { Account: "5x" } } }
  await refusedWith("BadArgs", payee)
})

test("without advanced: true, only the site table, as before", async () => {
  const said = await submit(remark, false)
  expect(said.result?.error?.code).toBe("UnsupportedCall")
  expect((await submit(remark, "true")).result?.error?.code).toBe("UnsupportedCall")
})
