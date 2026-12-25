// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, the popup's site bar. Before, it showed only for a connected site, and never in practice:
// the popup looked connected sites up by host ("siltapp.io") while the background keeps them by
// origin ("https://siltapp.io"), and without activeTab Chrome hid the tab's address. Now: on any
// website the bar shows. Connected: the account name and the site; not connected: "Not connected"
// and the site. Pressing it opens the accounts; a Silt site can be connected from there, any other
// site is told it can't connect. A browser page (new tab, settings) shows no bar.
// The real toolbar, pill, drawer and account switches; the tab, background, accounts and account
// rows are stand-ins.
import { Subscribe } from "@react-rxjs/core"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver

const tab = vi.hoisted(() => ({ url: undefined as string | undefined }))
vi.mock("@ui/state/browser", () => ({ useCurrentTab: () => ({ url: tab.url }) }))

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

import { AuthorisedSiteToolbar } from "@ui/apps/popup/components/AuthorisedSiteToolbar"

const mount = () =>
  render(
    <Subscribe>
      <main id="main">
        <AuthorisedSiteToolbar />
      </main>
    </Subscribe>
  )
const site = (origin: string, accounts: string[]): Site => ({
  origin,
  name: origin,
  accounts,
  connectedAt: 1,
})
/** the bar */
const bar = () => document.querySelector<HTMLElement>("[data-testid=site-bar]")

beforeEach(() => {
  bg.sites = {}
  dappSiteConnect.mockClear()
  dappSiteAccounts.mockClear()
})
afterEach(cleanup)

test("fail-first: siltapp.io, connected, shows the account and the site", async () => {
  tab.url = "https://siltapp.io/stake?netuid=2"
  bg.sites = { "https://siltapp.io": site("https://siltapp.io", [ME]) }
  mount()
  expect(bar()?.textContent).toContain("Main account")
  expect(bar()?.textContent).toContain("siltapp.io")
})

test("fail-first: testnet.siltapp.io, not connected, shows Not connected and the site", async () => {
  tab.url = "https://testnet.siltapp.io/"
  bg.sites = { "https://siltapp.io": site("https://siltapp.io", [ME]) }
  mount()
  expect(bar()?.textContent).toContain("Not connected")
  expect(bar()?.textContent).toContain("testnet.siltapp.io")
})

test("a connected site with every account taken away shows Not connected", async () => {
  tab.url = "https://siltapp.io/"
  bg.sites = { "https://siltapp.io": site("https://siltapp.io", []) }
  mount()
  expect(bar()?.textContent).toContain("Not connected")
})

test("fail-first: pressing Not connected on a Silt site lets the person connect an account", async () => {
  tab.url = "https://testnet.siltapp.io/wallet"
  mount()
  await act(async () => fireEvent.click(bar() as HTMLElement))
  expect(document.body.textContent).toContain("Choose the accounts to connect to")
  await act(async () => fireEvent.click(screen.getByText("switch Main account")))
  expect(dappSiteConnect).toHaveBeenCalledWith("https://testnet.siltapp.io", [ME])
  expect(dappSiteAccounts).not.toHaveBeenCalled()
  // the background stores it; the bar follows
  await act(async () =>
    bg.push({ "https://testnet.siltapp.io": site("https://testnet.siltapp.io", [ME]) })
  )
  expect(bar()?.textContent).toContain("Main account")
})

test("a connected site's switches change its accounts, as before", async () => {
  tab.url = "https://siltapp.io/"
  bg.sites = { "https://siltapp.io": site("https://siltapp.io", [ME]) }
  mount()
  await act(async () => fireEvent.click(bar() as HTMLElement))
  await act(async () => fireEvent.click(screen.getByText("switch Main account")))
  expect(dappSiteAccounts).toHaveBeenCalledWith("https://siltapp.io", [])
  expect(dappSiteConnect).not.toHaveBeenCalled()
})

test("another website shows Not connected, and pressing it says it can't connect", async () => {
  tab.url = "https://example.com/page"
  mount()
  expect(bar()?.textContent).toContain("example.com")
  await act(async () => fireEvent.click(bar() as HTMLElement))
  expect(document.body.textContent).toContain("can't connect to Silt Wallet")
  expect(document.body.textContent).toContain("testnet.siltapp.io")
  // not Silt Console in 4.5.0 (Lee, Dec 22)
  expect(document.body.textContent).not.toContain("console.")
  expect(screen.queryByText("switch Main account")).toBeNull()
})

test("no bar on a browser page, or when the browser gives no address", async () => {
  for (const url of [
    "chrome://newtab/",
    "chrome-extension://x/popup.html",
    "about:blank",
    undefined,
  ]) {
    tab.url = url
    const view = mount()
    expect(bar()).toBeNull()
    view.unmount()
  }
})
