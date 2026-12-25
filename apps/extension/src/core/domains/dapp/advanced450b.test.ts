// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 diff 03b, for W7: W45-3 covers developer calls. The wallet queues a developer call with
// the spec it checked it against, whatever the page sends, and signing refuses any transaction for
// another spec, so an upgrade between the check and signing signs nothing. (Harness:
// advanced450.test.ts.)
import { TESTNET_GENESIS } from "@common/siltAdvanced"
import { beforeEach, expect, test, vi } from "vitest"
import { nposRuntime } from "../../../ui/silt/chain/fixtures/runtime"

const testnetRt = nposRuntime("testnet-502")
const TESTNET_REGISTRY: string = testnetRt.registryJson()
const SPEC = 502
const remark = { pallet: "System", method: "remark", args: { remark: "0x01" } }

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
const siltSign = vi.fn()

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

test("a developer call is queued with the spec the wallet checked, not the page's", async () => {
  const said = await ask("submit", {
    address: "5me",
    genesisHash: TESTNET_GENESIS,
    call: remark,
    advanced: true,
    checkedSpec: 999,
  })
  expect(said.event?.status).toBe("awaiting-approval")
  const view = dappService.requests$.value.at(-1) as {
    request: { checkedSpec: number; advanced: boolean }
  }
  expect(view.request.advanced).toBe(true)
  expect(view.request.checkedSpec).toBe(SPEC)
})

test("an upgrade between that check and signing: signing refuses, nothing is signed", async () => {
  // the window passes every site request's checkedSpec to signing (PolkadotSignRequestContext's
  // draft, for developer calls too); this is that step with a transaction for the next spec
  vi.doMock("../../../ui/api", () => ({ api: { siltSign } }))
  vi.doMock("../../../ui/silt/chain/recipients", () => ({ assertRecipientsCleared: vi.fn() }))
  const { signAndSubmit, SPEC_CHANGED } = await import("../../../ui/silt/submit")
  const tx = {
    genesis: "0xa",
    callHex: "0x00",
    payload: new Uint8Array(),
    era: { period: 64, current: 100 },
    specVersion: SPEC + 1,
  }
  const client = { genesisHash: async () => "0xa", bestNumber: async () => 100 }
  const account = { type: "keypair", address: "5me", curve: "silt-mldsa65" }
  await expect(
    signAndSubmit(
      client as never,
      account as never,
      { tx, call: {}, summary: "", decoded: {} } as never,
      { specVersion: SPEC }
    )
  ).rejects.toThrow(SPEC_CHANGED)
  expect(siltSign).not.toHaveBeenCalled()
})
