// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.1, Silt Console site access in the background (DESIGN-console-451.md; W7 points 1–3).
// Chrome's permissions, scripting, tabs and storage are stand-ins that keep their state here.
import { CONSOLE_MATCHES, consoleOriginOf } from "@common/siltDapp"
import { beforeEach, expect, test, vi } from "vitest"

const GENESIS = `0x${"a".repeat(64)}`
const PORTAL = "https://siltapp.io"
const CONSOLE = "https://console.siltapp.io"
const TEST_CONSOLE = "https://console.testnet.siltapp.io"

const popupOpen = vi.fn(async () => 1)
vi.mock("../../libs/WindowManager", () => ({ windowManager: { popupOpen } }))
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

type Script = chrome.scripting.RegisteredContentScript
let store: Record<string, unknown>
let session: Record<string, unknown>
let granted: Set<string>
let registered: Script[]
let tabs: Record<number, { url?: string }>
const reload = vi.fn(async (_: number) => {})
const permRemove = vi.fn(async (p: { origins: string[] }) => {
  for (const o of p.origins) granted.delete(o)
  return true
})
const area = (get: () => Record<string, unknown>) => ({
  get: async (k: string | string[]) =>
    structuredClone(Object.fromEntries([k].flat().map((x) => [x, get()[x]]))),
  set: async (v: Record<string, unknown>) => Object.assign(get(), structuredClone(v)),
  remove: async (k: string) => {
    delete get()[k]
  },
})
vi.stubGlobal("WebSocket", Socket)
vi.stubGlobal("chrome", {
  runtime: { id: "wallet", onInstalled: { addListener: () => {} } },
  storage: {
    onChanged: { addListener: () => {} },
    local: area(() => store),
    session: area(() => session),
  },
  permissions: {
    contains: async (p: { origins: string[] }) => p.origins.every((o) => granted.has(o)),
    getAll: async () => ({ permissions: [], origins: [...granted] }),
    remove: permRemove,
    onAdded: { addListener: () => {} },
    onRemoved: { addListener: () => {} },
  },
  scripting: {
    getRegisteredContentScripts: async () => structuredClone(registered),
    registerContentScripts: async (s: Script[]) => {
      for (const x of s) if (registered.some((r) => r.id === x.id)) throw new Error("duplicate")
      registered.push(...structuredClone(s))
    },
    unregisterContentScripts: async (f?: { ids?: string[] }) => {
      registered = f?.ids ? registered.filter((r) => !f.ids?.includes(r.id)) : []
    },
  },
  tabs: {
    get: async (id: number) => {
      if (!tabs[id]) throw new Error("No tab")
      return { id, ...tabs[id] }
    },
    reload,
  },
})

const { dappService, connectSiteFromWallet } = await import("./service")
const {
  CONSOLE_SCRIPT_IDS,
  onConsoleAdded,
  onConsoleRemoved,
  removeConsoleAccess,
  syncConsoleScripts,
} = await import("./consoleAccess")

type Said = { id: number; result?: unknown; error?: { code: string }; event?: unknown }
/** A page connection from a tab on `origin`. */
function page(origin: string) {
  const said: Said[] = []
  let send = (_: object) => {}
  const disconnect = vi.fn()
  dappService.handlePort({
    name: "silt-dapp",
    sender: { id: "wallet", tab: {}, frameId: 0, origin, url: `${origin}/` },
    postMessage: (m: Said) => said.push(m),
    disconnect,
    onDisconnect: { addListener: () => {} },
    onMessage: {
      addListener: (f: typeof send) => {
        send = f
      },
    },
  } as never)
  let n = 0
  const ask = async (method: string, wait = true): Promise<Said | undefined> => {
    const id = ++n
    send({ id, method })
    for (let i = 0; wait && i < 50 && !said.some((s) => s.id === id); i++)
      await new Promise((r) => setTimeout(r, 10))
    return said.find((s) => s.id === id)
  }
  return { ask, said, disconnect }
}
const settle = () => new Promise((r) => setTimeout(r, 50))

beforeEach(async () => {
  store = {
    siltNetwork: { id: "custom", name: "Net", endpoint: "wss://node", genesis: GENESIS },
    siltSites: { [PORTAL]: { origin: PORTAL, accounts: ["5me"] } },
  }
  session = {}
  granted = new Set()
  registered = []
  tabs = {}
  reload.mockClear()
  popupOpen.mockClear()
  permRemove.mockClear()
  for (const r of dappService.requests$.value)
    dappService.reject(r.id, { code: "Rejected", message: "" })
})

const grant = async (origin: string, tabId?: number) => {
  if (tabId !== undefined) session.siltConsolePending = { tabId, origin, at: Date.now() }
  granted.add(`${origin}/*`)
  await onConsoleAdded({ origins: [`${origin}/*`] })
}

// ---- W7 point 1: the Console origin is a list entry, compared whole ----

test("a tab's Console origin is the CONSOLE_ORIGINS entry equal to it, never one made from it", () => {
  expect(consoleOriginOf(`${CONSOLE}/accounts`)).toBe(CONSOLE)
  expect(consoleOriginOf(`${TEST_CONSOLE}/`)).toBe(TEST_CONSOLE)
  for (const u of [
    "https://console.siltapp.io.evil.com/",
    "https://console.siltapp.io.evil.com/https://console.siltapp.io",
    "http://console.siltapp.io/",
    "https://console.siltapp.io:8443/",
    "https://x.console.siltapp.io/",
    "https://evil.com/?https://console.siltapp.io",
    "https://siltapp.io/",
    "not a url",
    undefined,
  ])
    expect(consoleOriginOf(u), String(u)).toBeUndefined()
  expect(CONSOLE_MATCHES).toEqual([`${CONSOLE}/*`, `${TEST_CONSOLE}/*`])
})

// ---- not granted ----

test("not granted: Console's page is refused, nothing is registered, the wallet can't connect it", async () => {
  await syncConsoleScripts()
  expect(registered).toEqual([])
  const p = page(CONSOLE)
  expect((await p.ask("enable"))?.error?.code).toBe("Unauthorized")
  expect((await p.ask("accounts.get"))?.error?.code).toBe("Unauthorized")
  expect(popupOpen).not.toHaveBeenCalled()
  await expect(connectSiteFromWallet(CONSOLE, ["5me"])).rejects.toThrow("doesn't connect")
  expect((store.siltSites as Record<string, unknown>)[CONSOLE]).toBeUndefined()
})

// ---- granted ----

test("granted: exactly the manifest's two scripts, for that one Console site, and the tab reloads", async () => {
  tabs[7] = { url: `${CONSOLE}/extrinsics` }
  await grant(CONSOLE, 7)
  expect(registered.map((s) => s.id).sort()).toEqual([...CONSOLE_SCRIPT_IDS].sort())
  const bridge = registered.find((s) => s.id === "silt-console-bridge")
  const pg = registered.find((s) => s.id === "silt-console-page")
  expect(bridge).toMatchObject({
    js: ["content-scripts/silt-bridge.js"],
    matches: [`${CONSOLE}/*`],
    runAt: "document_start",
    allFrames: false,
    world: "ISOLATED",
  })
  expect(pg).toMatchObject({
    js: ["content-scripts/silt-page.js"],
    matches: [`${CONSOLE}/*`],
    runAt: "document_start",
    allFrames: false,
    world: "MAIN",
  })
  expect(reload).toHaveBeenCalledWith(7)
  expect(session.siltConsolePending).toBeUndefined()
})

test("both Console sites allowed: one pair of scripts matching both", async () => {
  await grant(CONSOLE)
  await grant(TEST_CONSOLE)
  expect(registered).toHaveLength(2)
  for (const s of registered) expect([...(s.matches ?? [])].sort()).toEqual(CONSOLE_MATCHES)
})

// ---- W7 point 2: which tab reloads ----

test("the tab is reloaded only if the note names that site and the tab is still on it", async () => {
  tabs[3] = { url: "https://example.com/" }
  await grant(CONSOLE, 3) // the tab moved away
  tabs[4] = { url: `${CONSOLE}/` }
  session.siltConsolePending = { tabId: 4, origin: TEST_CONSOLE, at: Date.now() }
  granted.add(`${CONSOLE}/*`)
  await onConsoleAdded({ origins: [`${CONSOLE}/*`] }) // the note is for the other site
  session.siltConsolePending = { tabId: 4, origin: CONSOLE, at: Date.now() - 10 * 60_000 }
  await onConsoleAdded({ origins: [`${CONSOLE}/*`] }) // an old note
  await grant(CONSOLE, 99) // the tab is gone
  await grant(CONSOLE) // no note at all
  expect(reload).not.toHaveBeenCalled()
  // still registered: the site bar then says "Reload Console to finish"
  expect(registered).toHaveLength(2)
})

test("a granted site that isn't a Console site is ignored: nothing registered, nothing reloaded", async () => {
  tabs[5] = { url: "https://evil.example/" }
  session.siltConsolePending = { tabId: 5, origin: "https://evil.example", at: Date.now() }
  granted.add("https://evil.example/*")
  await onConsoleAdded({
    origins: ["https://evil.example/*", "https://console.siltapp.io.evil.com/*"],
  })
  expect(registered).toEqual([])
  expect(reload).not.toHaveBeenCalled()
  expect((await page("https://evil.example").ask("enable"))?.error?.code).toBe("Unauthorized")
})

// ---- W7 point 3: granting is not connecting ----

test("granting connects no account: enable() opens the connect window, accounts come only from it", async () => {
  await grant(CONSOLE)
  const p = page(CONSOLE)
  // before enable: not connected
  expect((await p.ask("accounts.get"))?.error?.code).toBe("Unauthorized")
  expect((await p.ask("capabilities"))?.error?.code).toBe("Unauthorized")
  // enable: the wallet's connect window, and no answer until the person chooses
  const enabled = p.ask("enable")
  await settle()
  expect(popupOpen).toHaveBeenCalled()
  const req = dappService.requests$.value.find((r) => r.origin === CONSOLE)
  expect(req?.kind).toBe("connect")
  expect(p.said.some((s) => s.id === 3)).toBe(false)
  expect((store.siltSites as Record<string, unknown>)[CONSOLE]).toBeUndefined()
  // the person chooses
  await dappService.approveConnect(req!.id, ["5me"])
  expect((await enabled)?.result).toBe(true)
  expect((await p.ask("accounts.get"))?.result).toEqual([
    { address: "5me", name: "Me", kind: "v2" },
  ])
})

test("access removed while the connect window is open: approving connects nothing", async () => {
  await grant(CONSOLE)
  const p = page(CONSOLE)
  const enabled = p.ask("enable")
  await settle()
  const req = dappService.requests$.value.find((r) => r.origin === CONSOLE)
  granted.delete(`${CONSOLE}/*`)
  await expect(dappService.approveConnect(req!.id, ["5me"])).rejects.toThrow()
  expect((await enabled)?.error?.code).toBe("Unauthorized")
  expect((store.siltSites as Record<string, unknown>)[CONSOLE]).toBeUndefined()
})

test("granted: the wallet's own site bar may connect Console", async () => {
  await grant(CONSOLE)
  await connectSiteFromWallet(CONSOLE, ["5me"])
  expect((store.siltSites as Record<string, { accounts: string[] }>)[CONSOLE].accounts).toEqual([
    "5me",
  ])
})

// ---- revoked ----

test("revoked: scripts go, the site's connection goes, open pages are cut off, new ones refused", async () => {
  await grant(CONSOLE)
  await grant(TEST_CONSOLE)
  await connectSiteFromWallet(CONSOLE, ["5me"])
  const p = page(CONSOLE)
  expect((await p.ask("accounts.get"))?.result).toBeTruthy()
  const other = page(TEST_CONSOLE)
  await other.ask("accounts.get")
  const portal = page(PORTAL)
  await portal.ask("accounts.get")

  granted.delete(`${CONSOLE}/*`)
  await onConsoleRemoved({ origins: [`${CONSOLE}/*`] })

  // the other Console site keeps its scripts; this one has none
  expect(registered).toHaveLength(2)
  for (const s of registered) expect(s.matches).toEqual([`${TEST_CONSOLE}/*`])
  expect((store.siltSites as Record<string, unknown>)[CONSOLE]).toBeUndefined()
  expect(p.disconnect).toHaveBeenCalled()
  expect(other.disconnect).not.toHaveBeenCalled()
  expect(portal.disconnect).not.toHaveBeenCalled()
  expect((await page(CONSOLE).ask("accounts.get"))?.error?.code).toBe("Unauthorized")
  expect((await page(CONSOLE).ask("enable"))?.error?.code).toBe("Unauthorized")
})

test("revoked while a request waits: the request is gone, nothing can be approved for it", async () => {
  await grant(CONSOLE)
  const p = page(CONSOLE)
  void p.ask("enable", false)
  await settle()
  expect(dappService.requests$.value.some((r) => r.origin === CONSOLE)).toBe(true)
  granted.delete(`${CONSOLE}/*`)
  await onConsoleRemoved({ origins: [`${CONSOLE}/*`] })
  expect(dappService.requests$.value.some((r) => r.origin === CONSOLE)).toBe(false)
})

test("Disconnect in the wallet removes Console's site access; other sites keep theirs", async () => {
  await removeConsoleAccess(CONSOLE)
  expect(permRemove).toHaveBeenCalledWith({ origins: [`${CONSOLE}/*`] })
  permRemove.mockClear()
  await removeConsoleAccess(PORTAL)
  await removeConsoleAccess("https://console.siltapp.io.evil.com")
  expect(permRemove).not.toHaveBeenCalled()
})

// ---- sync on every start ----

test("on start, registrations follow the grants: stale ones go, missing ones come back", async () => {
  registered = [
    {
      id: "silt-console-bridge",
      js: ["content-scripts/silt-bridge.js"],
      matches: [`${CONSOLE}/*`],
    },
    { id: "something-else", js: ["x.js"], matches: ["https://evil.example/*"] },
  ] as Script[]
  await syncConsoleScripts()
  expect(registered).toEqual([])

  granted.add(`${TEST_CONSOLE}/*`)
  await syncConsoleScripts()
  expect(registered).toHaveLength(2)
  for (const s of registered) expect(s.matches).toEqual([`${TEST_CONSOLE}/*`])

  // matches that differ from the grants are corrected
  registered = registered.map((s) => ({ ...s, matches: [`${CONSOLE}/*`] }))
  await syncConsoleScripts()
  for (const s of registered) expect(s.matches).toEqual([`${TEST_CONSOLE}/*`])
})
