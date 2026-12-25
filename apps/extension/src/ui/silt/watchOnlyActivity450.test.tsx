// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, Activity for watch-only accounts (Lee). Before, Activity read only the accounts this
// wallet can sign for: a watched account's transfers were never asked of the indexer, and the
// account wasn't in Activity's account picker. Now a watched account is read like any other and
// marked "Watch-only". Activity itself signs nothing (rows open details and an explorer link).
// The real account lists, Activity streams, context, toolbar and picker; the background, the
// chain connection and the indexer are stand-ins.
import { Subscribe } from "@react-rxjs/core"
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { of } from "rxjs"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver

// the wallet's own log of sent transactions is empty: everything listed comes from the indexer
vi.hoisted(() => {
  const store = {
    get: async () => ({}),
    set: async () => {},
    remove: async () => {},
    onChanged: { addListener: () => {}, removeListener: () => {} },
  }
  ;(globalThis as Record<string, unknown>).chrome = {
    storage: {
      local: store,
      session: store,
      sync: store,
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
    runtime: { id: "test", getURL: (p: string) => p },
  }
})
const { MINE, WATCHED, GENESIS, INDEXER } = vi.hoisted(() => ({
  MINE: "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY",
  WATCHED: "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty",
  GENESIS: "0x1111111111111111111111111111111111111111111111111111111111111111",
  INDEXER: "https://indexer.test/market",
}))

vi.mock("@ui/api", () => ({
  api: {
    accountsSubscribe: (cb: (a: unknown[]) => void) => {
      cb([
        { address: MINE, name: "Main account", type: "keypair" },
        { address: WATCHED, name: "Friend", type: "watch-only", isPortfolio: false },
        {
          address: "5DAAnrj7VHTznn2AWBemMuyBwZWs6FNFjdyVXUeYum3PTXFy",
          name: "Bob",
          type: "contact",
        },
      ])
      return () => {}
    },
  },
}))
vi.mock("@core/domains/accounts/store.catalog", () => ({
  accountsCatalogStore: { observable: of({}), syncAccounts: () => {} },
}))
vi.mock("@ui/silt/streams", async (real) => ({
  ...(await real<object>()),
  siltConnection$: of({
    data: { genesis: GENESIS, network: { id: "testnet", indexer: INDEXER }, client: {} },
  }),
}))
vi.mock("@ui/silt/submit", () => ({ isOver: async () => false }))
vi.mock("@ui/state/chaindata", async (real) => ({
  ...(await real<object>()),
  useNetworks: () => [],
  useNetworkById: () => null,
  useToken: () => null,
}))
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (s: string) => s }),
}))
// the icons are SVG files, which these tests do not load
vi.mock("@talismn/icons", async (real) => ({
  ...(await real<object>()),
  ChevronDownIcon: () => null,
  ChevronLeftIcon: () => null,
  ChevronRightIcon: () => null,
  CheckCircleIcon: () => null,
  XIcon: () => null,
}))
vi.mock("@ui/domains/Account/AccountIcon", () => ({ AccountIcon: () => null }))
vi.mock("@ui/domains/Account/AccountTypeIcon", () => ({ AccountTypeIcon: () => null }))
vi.mock("@ui/domains/Account/Address", () => ({
  Address: (p: { address: string }) => <span>{p.address}</span>,
}))
vi.mock("@ui/util/copyAddress", () => ({ copyAddress: () => {} }))
vi.mock("@ui/domains/Account/AllAccountsIcon", () => ({ AllAccountsIcon: () => null }))

// two transfers the watched account received and sent, as the indexer records them
const transfer = (n: number, amount: string, over: object) => ({
  hash: `0x${String(n).padStart(64, "0")}`,
  block: 100 + n,
  time: 1_700_000_000_000 + n * 1000,
  kind: "Transfer",
  summary: "",
  fee: amount.startsWith("-") ? "125000" : null,
  failed: false,
  partial: null,
  change: [{ asset: "SILT", amount }],
  ...over,
})
const WATCHED_ROWS = [
  transfer(1, "5000000000", { kind: "Received", from: MINE, to: WATCHED }),
  transfer(2, "-2000000000", { from: WATCHED, to: MINE }),
]

const asked: string[] = []
beforeEach(() => {
  asked.length = 0
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      asked.push(url)
      const body = url.endsWith("/v1/status")
        ? { genesis: GENESIS }
        : url.endsWith(`/v1/activity/${WATCHED}`)
          ? WATCHED_ROWS
          : []
      return { ok: true, status: 200, json: async () => body } as Response
    })
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

import {
  TxHistoryProvider,
  useTxHistory,
} from "@ui/domains/Transactions/TxHistory/TxHistoryContext"
import { TxHistoryToolbar } from "@ui/domains/Transactions/TxHistory/TxHistoryToolbar"

const Listed = () => {
  const { transactions } = useTxHistory()
  return (
    <ul data-testid="listed">
      {transactions.map((tx) => (
        <li key={tx.id}>
          {tx.account} {tx.label}
        </li>
      ))}
    </ul>
  )
}

const mount = async () => {
  const r = render(
    <Subscribe>
      <main id="main">
        <TxHistoryProvider>
          <div data-testid="toolbar">
            <TxHistoryToolbar />
          </div>
          <Listed />
        </TxHistoryProvider>
      </main>
    </Subscribe>
  )
  // let the indexer stand-in answer
  await act(async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0))
  })
  return r
}

test("a watched account's activity is asked of the indexer and listed", async () => {
  await mount()
  expect(asked).toContain(`${INDEXER}/v1/activity/${WATCHED}`)
  expect(asked).toContain(`${INDEXER}/v1/activity/${MINE}`)
  // a contact isn't an account of this wallet: its address is never sent
  expect(asked.some((u) => u.includes("5DAAnrj7"))).toBe(false)
  const rows = within(screen.getByTestId("listed")).getAllByRole("listitem")
  expect(rows).toHaveLength(2)
  for (const row of rows) expect(row.textContent).toContain(WATCHED)
})

test("the account picker offers the watched account, marked Watch-only, and filters to it", async () => {
  await mount()
  fireEvent.click(within(screen.getByTestId("toolbar")).getByText("All accounts"))
  const friend = (await screen.findByText("Friend")).closest("button")!
  expect(within(friend).getByTestId("watch-only-tag").textContent).toBe("Watch-only")
  const main = screen.getByText("Main account").closest("button")!
  expect(within(main).queryByTestId("watch-only-tag")).toBeNull()
  expect(screen.queryByText("Bob")).toBeNull()

  fireEvent.click(friend)
  await act(async () => {})
  // the toolbar now names the watched account, still marked
  const bar = within(screen.getByTestId("toolbar")).getAllByRole("button")[0]!
  expect(bar.textContent).toContain("Friend")
  expect(within(bar).getByTestId("watch-only-tag")).toBeTruthy()
  expect(within(screen.getByTestId("listed")).getAllByRole("listitem")).toHaveLength(2)

  fireEvent.click(bar)
  fireEvent.click((await screen.findAllByText("Main account"))[0]!.closest("button")!)
  await act(async () => {})
  expect(within(screen.getByTestId("listed")).queryAllByRole("listitem")).toHaveLength(0)
})
