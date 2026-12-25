// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 diff 03c: the two switches behind developer calls. "Allow developer calls" is set per site,
// only from the wallet's own pages, only while Subnet developer mode is on; turning developer mode
// off turns every site's switch off; a page can't set either.
import { beforeEach, expect, test, vi } from "vitest"

vi.mock("../../libs/WindowManager", () => ({ windowManager: { popupOpen: async () => 1 } }))
const account = { address: "5me", name: "Me", type: "keypair", curve: "silt-mldsa65" }
vi.mock("../keyring/store", () => ({
  keyringStore: { accounts$: { subscribe: () => {} }, getAccounts: async () => [account] },
}))
vi.mock("@common/log", () => ({ log: { error: vi.fn() } }))
vi.mock("@common/siltCore", () => ({ loadSiltCore: async () => ({}) }))

let store: Record<string, unknown>
const listeners: ((changes: object, area: string) => void)[] = []
vi.stubGlobal("chrome", {
  runtime: { id: "wallet" },
  storage: {
    onChanged: { addListener: (f: (typeof listeners)[number]) => listeners.push(f) },
    local: {
      get: async (k: string | string[]) =>
        structuredClone(Object.fromEntries([k].flat().map((x) => [x, store[x]]))),
      set: async (v: Record<string, unknown>) => Object.assign(store, structuredClone(v)),
    },
  },
})
const { dappService, readSites, setSiteAdvanced, clearAdvancedUnlessDeveloper } = await import(
  "./service"
)

// two sites on the allow-list (Silt Console waits for 4.5.1: Lee, Dec 22)
const A = "https://siltapp.io"
const B = "https://testnet.siltapp.io"
const site = (origin: string, more = {}) => ({ origin, name: origin, accounts: ["5me"], ...more })
const tick = () => new Promise((r) => setTimeout(r, 20))

beforeEach(() => {
  store = {
    settings: { subnetDeveloperMode: true },
    siltSites: { [A]: site(A), [B]: site(B) },
  }
})

test("on only while Subnet developer mode is on; off removes it", async () => {
  await setSiteAdvanced(A, true)
  expect((await readSites())[A].advanced).toBe(true)
  expect((await readSites())[B].advanced).toBeUndefined()
  await setSiteAdvanced(A, false)
  expect("advanced" in (await readSites())[A]).toBe(false)
})

test("fail-first: with Subnet developer mode off it can't be turned on", async () => {
  store.settings = { subnetDeveloperMode: false }
  await expect(setSiteAdvanced(A, true)).rejects.toThrow(/developer mode is off/)
  expect((await readSites())[A].advanced).toBeUndefined()
  store.settings = undefined
  await expect(setSiteAdvanced(A, true)).rejects.toThrow()
})

test("a site that isn't connected can't be switched", async () => {
  await expect(setSiteAdvanced("https://other.example", true)).rejects.toThrow(/isn't connected/)
})

test("fail-first: developer mode off turns every site's switch off", async () => {
  store.siltSites = { [A]: site(A, { advanced: true }), [B]: site(B, { advanced: true }) }
  await clearAdvancedUnlessDeveloper()
  expect((await readSites())[A].advanced).toBe(true) // still on: nothing to clear
  store.settings = { subnetDeveloperMode: false }
  await clearAdvancedUnlessDeveloper()
  const sites = await readSites()
  expect(sites[A].advanced).toBeUndefined()
  expect(sites[B].advanced).toBeUndefined()
  expect(sites[A].accounts).toEqual(["5me"])
})

test("fail-first: the wallet clears them by itself when the setting changes", async () => {
  void dappService
  store.siltSites = { [A]: site(A, { advanced: true }) }
  store.settings = { subnetDeveloperMode: false }
  for (const f of listeners) f({ settings: { newValue: store.settings } }, "local")
  await tick()
  expect((await readSites())[A].advanced).toBeUndefined()
})

test("a page can't set it: the site connection has no such method", async () => {
  const said: { error?: { code: string } }[] = []
  let send = (_: object) => {}
  dappService.handlePort({
    name: "silt-dapp",
    sender: { id: "wallet", tab: {}, frameId: 0, origin: A, url: `${A}/` },
    postMessage: (m: { error?: { code: string } }) => said.push(m),
    onDisconnect: { addListener: () => {} },
    onMessage: {
      addListener: (f: typeof send) => {
        send = f
      },
    },
  } as never)
  for (const method of ["sites.advanced", "dapp.sites.advanced", "pri(dapp.sites.advanced)"])
    send({ id: 1, method, params: { origin: A, on: true } })
  await tick()
  expect(said.length).toBe(3)
  for (const s of said) expect(s.error?.code).toBe("UnsupportedCall")
  expect((await readSites())[A].advanced).toBeUndefined()
})
