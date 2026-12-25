// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, the popup's site bar: the person can connect the open Silt site from the wallet, before
// the site asks. Only for a site on the allow-list, only with the wallet's own signing accounts,
// at least one. A site already connected keeps its name, date and developer-calls switch. The
// site then finds itself connected when it asks, without a second prompt.
import { beforeEach, expect, test, vi } from "vitest"

vi.mock("../../libs/WindowManager", () => ({ windowManager: { popupOpen: async () => 1 } }))
const account = { address: "5me", name: "Me", type: "keypair", curve: "silt-mldsa65" }
const watched = { address: "5watched", name: "Watched", type: "watch-only" }
vi.mock("../keyring/store", () => ({
  keyringStore: {
    accounts$: { subscribe: () => {} },
    getAccounts: async () => [account, watched],
  },
}))
vi.mock("@common/log", () => ({ log: { error: vi.fn() } }))
vi.mock("@common/siltCore", () => ({ loadSiltCore: async () => ({}) }))

let store: Record<string, unknown>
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
const { connectSiteFromWallet, dappService, readSites } = await import("./service")
const { DappHandler } = await import("./handler")

const PORTAL = "https://siltapp.io"
const TESTNET = "https://testnet.siltapp.io"

beforeEach(() => {
  store = {}
})

type Said = { id: number; result?: unknown; error?: { code: string } }
/** what the site at `origin` hears when it asks `method` */
async function ask(origin: string, method: string, params?: unknown): Promise<Said> {
  const said: Said[] = []
  let send = (_: object) => {}
  dappService.handlePort({
    name: "silt-dapp",
    sender: { id: "wallet", tab: {}, frameId: 0, origin, url: `${origin}/` },
    postMessage: (m: Said) => said.push(m),
    onDisconnect: { addListener: () => {} },
    onMessage: { addListener: (f: typeof send) => (send = f) },
  } as never)
  send({ id: 1, method, params })
  for (let i = 0; i < 100 && !said.length; i++) await new Promise((r) => setTimeout(r, 10))
  return said[0]
}

test("siltapp.io and testnet.siltapp.io can be connected from the wallet", async () => {
  await connectSiteFromWallet(PORTAL, ["5me"])
  await connectSiteFromWallet(TESTNET, ["5me", "5me"])
  const sites = await readSites()
  expect(sites[PORTAL]).toMatchObject({ origin: PORTAL, name: PORTAL, accounts: ["5me"] })
  expect(sites[TESTNET].accounts).toEqual(["5me"])
  expect(typeof sites[PORTAL].connectedAt).toBe("number")
})

test("the site then finds itself connected: no second prompt, and it sees the account", async () => {
  expect((await ask(PORTAL, "accounts.get")).error?.code).toBe("Unauthorized")
  await connectSiteFromWallet(PORTAL, ["5me"])
  const queued = dappService.requests$.value.length
  expect((await ask(PORTAL, "enable", { name: "Silt" })).result).toBe(true)
  expect(dappService.requests$.value.length).toBe(queued)
  const got = (await ask(PORTAL, "accounts.get")).result as { address: string }[]
  expect(got.map((a) => a.address)).toEqual(["5me"])
})

test("fail-first: a site that isn't one of Silt's can't be connected this way", async () => {
  for (const origin of [
    "https://example.com",
    "https://siltapp.io.example.com",
    "http://siltapp.io",
    "https://siltapp.io/",
    "siltapp.io",
  ])
    await expect(connectSiteFromWallet(origin, ["5me"])).rejects.toThrow(/doesn't connect/)
  expect(await readSites()).toEqual({})
})

test("fail-first: no account, or one that isn't the wallet's own signing account, is refused", async () => {
  await expect(connectSiteFromWallet(PORTAL, [])).rejects.toThrow(/at least one/)
  await expect(connectSiteFromWallet(PORTAL, ["5watched"])).rejects.toThrow(/Unknown account/)
  await expect(connectSiteFromWallet(PORTAL, ["5someone"])).rejects.toThrow(/Unknown account/)
  expect(await readSites()).toEqual({})
})

test("a site already connected keeps its name, date and developer-calls switch", async () => {
  store.siltSites = {
    [PORTAL]: { origin: PORTAL, name: "Silt", accounts: [], connectedAt: 1, advanced: true },
  }
  await connectSiteFromWallet(PORTAL, ["5me"])
  expect((await readSites())[PORTAL]).toEqual({
    origin: PORTAL,
    name: "Silt",
    accounts: ["5me"],
    connectedAt: 1,
    advanced: true,
  })
})

test("the wallet's pages reach it as pri(dapp.sites.connect)", async () => {
  const handler = new DappHandler({} as never)
  await handler.handle("1", "pri(dapp.sites.connect)", { origin: PORTAL, accounts: ["5me"] }, {
    postMessage: () => {},
  } as never)
  expect((await readSites())[PORTAL].accounts).toEqual(["5me"])
})
