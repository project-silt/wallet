// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0: silt.capabilities(), and Silt Console's origins left out. A new site in the manifest is a
// host privilege increase, and Chrome turns the wallet off for everyone updating until they accept
// it, so Console waits for 4.5.1, asked for only when someone connects from it (Lee, Dec 22,
// option (a); W7). The portal and Console never share a connection.
import { ALLOWED_MATCHES, dappCallNames, isAllowedOrigin } from "@common/siltDapp"
import { beforeEach, expect, test, vi } from "vitest"

const GENESIS = `0x${"a".repeat(64)}`
const PORTAL = "https://siltapp.io"
const CONSOLE = "https://console.siltapp.io"
const TEST_CONSOLE = "https://console.testnet.siltapp.io"

vi.mock("../../libs/WindowManager", () => ({ windowManager: { popupOpen: async () => 1 } }))
const account = { address: "5me", name: "Me", type: "keypair", curve: "silt-mldsa65" }
vi.mock("../keyring/store", () => ({
  keyringStore: { accounts$: { subscribe: () => {} }, getAccounts: async () => [account] },
}))
vi.mock("@common/log", () => ({ log: { error: vi.fn() } }))
vi.mock("@common/siltCore", () => ({ loadSiltCore: async () => ({}) }))

const answers: Record<string, unknown> = {
  chain_getBlockHash: GENESIS,
  state_getRuntimeVersion: { specVersion: 7 },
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

type Said = { id: number; result?: unknown; error?: { code: string } }
/** One request from a tab on `origin`; returns what the wallet said back. */
async function ask(origin: string, method: string): Promise<Said> {
  const said: Said[] = []
  let send = (_: object) => {}
  dappService.handlePort({
    name: "silt-dapp",
    sender: { id: "wallet", tab: {}, frameId: 0, origin, url: `${origin}/` },
    postMessage: (m: Said) => said.push(m),
    onDisconnect: { addListener: () => {} },
    onMessage: {
      addListener: (f: typeof send) => {
        send = f
      },
    },
  } as never)
  send({ id: 1, method })
  for (let i = 0; i < 50 && !said.length; i++) await new Promise((r) => setTimeout(r, 10))
  return said[0]
}

beforeEach(() => {
  store = {
    siltNetwork: { id: "custom", name: "Net", endpoint: "wss://node", genesis: GENESIS },
    siltSites: { [PORTAL]: { origin: PORTAL, accounts: ["5me"] } },
  }
})

test("in 4.5.0 Console's two origins may not ask to connect, nor may look-alikes", () => {
  expect(isAllowedOrigin(CONSOLE)).toBe(false)
  expect(isAllowedOrigin(TEST_CONSOLE)).toBe(false)
  expect(ALLOWED_MATCHES).not.toContain("https://console.siltapp.io/*")
  expect(ALLOWED_MATCHES).not.toContain("https://console.testnet.siltapp.io/*")
  // the manifest's sites are 4.4.4's, so updating is no host privilege increase
  expect(ALLOWED_MATCHES).toEqual(["https://siltapp.io/*", "https://testnet.siltapp.io/*"])
  for (const o of [
    "http://console.siltapp.io",
    "https://console.siltapp.io.evil.example",
    "https://x.console.siltapp.io",
    "https://console-siltapp.io",
    "https://console.siltapp.io:8443",
  ])
    expect(isAllowedOrigin(o), o).toBe(false)
})

test("a connected portal doesn't connect Console: Console hears Unauthorized", async () => {
  expect((await ask(CONSOLE, "accounts.get")).error?.code).toBe("Unauthorized")
  expect((await ask(CONSOLE, "capabilities")).error?.code).toBe("Unauthorized")
  expect((await ask(PORTAL, "accounts.get")).result).toEqual([
    { address: "5me", name: "Me", kind: "v2" },
  ])
})

test("capabilities() before enable(): Unauthorized", async () => {
  store.siltSites = {}
  expect((await ask(PORTAL, "capabilities")).error?.code).toBe("Unauthorized")
})

test("capabilities() once connected: the network, its spec, no generic path, the signed calls", async () => {
  store.siltSites = { [PORTAL]: { origin: PORTAL, accounts: ["5me"] } }
  const { result } = await ask(PORTAL, "capabilities")
  expect(result).toEqual({
    network: { genesisHash: GENESIS, name: "Net" },
    specVersion: 7,
    advanced: false,
    calls: dappCallNames(),
  })
  const calls = (result as { calls: string[] }).calls
  expect(calls).toContain("Staking.set_payee")
  expect(calls).toContain("OrderBook.place_offer")
  expect(calls).not.toContain("Proxy.proxy")
  expect(calls).not.toContain("Balances.transfer_all")
})
