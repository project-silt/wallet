// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.1, the popup's site bar on a Silt Console tab (DESIGN-console-451.md; W7 points 1–3). Before
// access is allowed: "Allow Silt Console", which asks Chrome for that one site, straight from the
// click. Allowed but the page hasn't reloaded: "Reload Console to finish". Allowed and running: the
// usual account list, with no account connected until the person picks one. Any other site asks
// Chrome nothing. Chrome's permissions, scripting, tabs and storage are stand-ins.
import { Subscribe } from "@react-rxjs/core"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver

const tab = vi.hoisted(() => ({
  url: undefined as string | undefined,
  id: 7 as number | undefined,
}))
vi.mock("@ui/state/browser", () => ({ useCurrentTab: () => ({ url: tab.url, id: tab.id }) }))

type Site = { origin: string; name: string; accounts: string[]; connectedAt: number }
const bg = vi.hoisted(() => ({
  sites: {} as Record<string, Site>,
  push: (_: Record<string, Site>) => {},
}))
const dappSiteConnect = vi.fn(async () => true)
const dappSiteAccounts = vi.fn(async () => true)
vi.mock("@ui/api", () => ({
  api: {
    dappSitesSubscribe: (cb: (s: Record<string, Site>) => void) => {
      bg.push = cb
      cb(bg.sites)
      return () => {}
    },
    dappSiteConnect: (...a: unknown[]) => dappSiteConnect(...(a as [])),
    dappSiteAccounts: (...a: unknown[]) => dappSiteAccounts(...(a as [])),
  },
}))
const ME = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
const me = { address: ME, name: "Main account", type: "keypair" }
vi.mock("@ui/state/accounts", () => ({ useAccounts: () => [me] }))
vi.mock("@ui/hooks/useInjectableAccounts", () => ({ useInjectableAccounts: () => [me] }))
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (s: string, o?: Record<string, unknown>) =>
      s.replace(/\{\{(\w+)\}\}/g, (_, k) => String(o?.[k])),
  }),
}))
// the icons are SVG files, which these tests do not load
vi.mock("@talismn/icons", async (real) => ({
  ...(await real<object>()),
  ChevronDownIcon: () => null,
  XIcon: () => null,
}))
vi.mock("@ui/components/AppPill", () => ({ AppPill: () => null }))
vi.mock("@ui/domains/Site/ConnectAccountsContainer", () => ({
  ConnectAccountsContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock("@ui/domains/Site/ConnectAccountToggleButtonRow", () => ({
  ConnectAccountToggleButtonRow: (p: { account: { name: string }; onClick: () => void }) => (
    <button type="button" onClick={p.onClick}>
      switch {p.account.name}
    </button>
  ),
}))

type Perm = { origins: string[] }
const granted = new Set<string>()
let pageReady = false
const calls: string[] = []
const request = vi.fn((p: Perm) => {
  calls.push("request")
  for (const o of p.origins) granted.add(o)
  pageReady = true
  return Promise.resolve(true)
})
const contains = vi.fn(async (p: Perm) => p.origins.every((o) => granted.has(o)))
const sessionSet = vi.fn((_: Record<string, unknown>) => {
  calls.push("note")
  return Promise.resolve()
})
const executeScript = vi.fn(async () => [{ result: pageReady }])
const reload = vi.fn(async () => {})
vi.stubGlobal("chrome", {
  permissions: { request, contains },
  storage: { session: { set: sessionSet } },
  scripting: { executeScript },
  tabs: { reload },
})

import { ConnectedAccounts } from "@ui/domains/Site/ConnectedAccounts"

const mount = async () => {
  const r = render(
    <Subscribe>
      <ConnectedAccounts />
    </Subscribe>
  )
  await act(async () => new Promise((res) => setTimeout(res, 20)))
  return r
}
const allowButton = () => screen.queryByText("Allow Silt Console")

beforeEach(() => {
  bg.sites = {}
  tab.id = 7
  granted.clear()
  pageReady = false
  calls.length = 0
  for (const f of [
    dappSiteConnect,
    dappSiteAccounts,
    request,
    contains,
    sessionSet,
    executeScript,
    reload,
  ])
    f.mockClear()
})
afterEach(cleanup)

test("W7 point 1: a look-alike of Console shows no Allow button and asks Chrome nothing", async () => {
  for (const url of [
    "https://console.siltapp.io.evil.com/",
    "https://console.siltapp.io.evil.com/https://console.siltapp.io",
    "http://console.siltapp.io/",
    "https://x.console.siltapp.io/",
  ]) {
    tab.url = url
    await mount()
    expect(allowButton(), url).toBeNull()
    expect(document.body.textContent).toContain("can't connect to Silt Wallet")
    cleanup()
  }
  expect(contains).not.toHaveBeenCalled()
  expect(request).not.toHaveBeenCalled()
})

test("siltapp.io asks Chrome nothing and shows the accounts, as in 4.5.0", async () => {
  tab.url = "https://siltapp.io/"
  await mount()
  expect(allowButton()).toBeNull()
  expect(document.body.textContent).toContain("Choose the accounts to connect to")
  expect(contains).not.toHaveBeenCalled()
})

test("fail-first: Console, not allowed: the Allow button and no account list", async () => {
  tab.url = "https://console.siltapp.io/#/extrinsics"
  await mount()
  expect(allowButton()).not.toBeNull()
  expect(screen.getByTestId("console-ask").textContent).toContain("console.siltapp.io")
  expect(screen.queryByText("switch Main account")).toBeNull()
  expect(request).not.toHaveBeenCalled()
})

test("fail-first: Allow asks Chrome for that one site in the click, after noting the tab", async () => {
  tab.url = "https://console.testnet.siltapp.io/#/accounts"
  await mount()
  fireEvent.click(allowButton() as HTMLElement)
  // in the click itself: no waiting first, or Chrome refuses to show its dialog
  expect(request).toHaveBeenCalledTimes(1)
  expect(request).toHaveBeenCalledWith({ origins: ["https://console.testnet.siltapp.io/*"] })
  expect(calls).toEqual(["note", "request"])
  const note = sessionSet.mock.calls[0][0].siltConsolePending as Record<string, unknown>
  expect(note).toMatchObject({ tabId: 7, origin: "https://console.testnet.siltapp.io" })
  // once the page has the wallet: the account list, nothing connected by allowing
  await act(async () => new Promise((res) => setTimeout(res, 50)))
  expect(screen.getByText("switch Main account")).toBeTruthy()
  expect(dappSiteConnect).not.toHaveBeenCalled()
  expect(dappSiteAccounts).not.toHaveBeenCalled()
})

test("allowed but the page hasn't reloaded: Reload Console to finish, and the button reloads that tab", async () => {
  tab.url = "https://console.siltapp.io/"
  granted.add("https://console.siltapp.io/*")
  const close = vi.spyOn(window, "close").mockImplementation(() => {})
  await mount()
  expect(screen.getByTestId("console-reload").textContent).toContain("Reload Console to finish")
  expect(allowButton()).toBeNull()
  fireEvent.click(screen.getByText("Reload Console"))
  expect(reload).toHaveBeenCalledWith(7)
  close.mockRestore()
})

test("allowed and running: the usual account list; connecting is the person's choice", async () => {
  tab.url = "https://console.siltapp.io/"
  granted.add("https://console.siltapp.io/*")
  pageReady = true
  await mount()
  expect(document.body.textContent).toContain("Choose the accounts to connect to")
  expect(dappSiteConnect).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(screen.getByText("switch Main account")))
  expect(dappSiteConnect).toHaveBeenCalledWith("https://console.siltapp.io", [ME])
})

test("allowing the other Console site doesn't make this one ready", async () => {
  tab.url = "https://console.siltapp.io/"
  granted.add("https://console.testnet.siltapp.io/*")
  pageReady = true
  await mount()
  expect(allowButton()).not.toBeNull()
})
