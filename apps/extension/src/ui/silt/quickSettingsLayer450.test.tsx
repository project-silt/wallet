// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0: the popup's quick Settings panel sits above its own dimming layer. Before, the panel and
// the nav bar shared a container at z-5 while the dimming layer was z-20, so the panel showed
// blurred and could not be used. Open: the panel and nav are above the layer. Closed: the nav
// keeps its low layer, so it never covers what scrolls behind it.
// The auto-lock drawer, opened from the panel, is above both.
// The real BottomNav, QuickSettings and AutoLockDrawer; the background and settings are stand-ins.
import { Subscribe } from "@react-rxjs/core"
import { act, cleanup, render } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, test, vi } from "vitest"

// jsdom has no ResizeObserver; the drawer's scroll area asks for one
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver

vi.mock("@ui/api", () => ({ api: { dashboardOpen: vi.fn() } }))
vi.mock("@ui/hooks/useMnemonicsAllBackedUp", () => ({ useMnemonicsAllBackedUp: () => true }))
vi.mock("@ui/state/settings", () => ({ useSetting: () => [false, vi.fn()] }))
// the icons are SVG files, which these tests do not load
vi.mock("@talismn/icons", async (real) => ({
  ...(await real<object>()),
  ChevronLeftIcon: () => null,
  CloseIcon: () => null,
  ExpandIcon: () => null,
  HistoryIcon: () => null,
}))
vi.mock("@ui/theme/logos", () => ({ SiltMonoIcon: () => null }))
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (s: string) => s }) }))

import { useAutoLockDrawerOpenClose } from "@ui/apps/popup/components/Navigation/AutoLockDrawer"
import { BottomNav } from "@ui/apps/popup/components/Navigation/BottomNav"
import { useQuickSettingsOpenClose } from "@ui/apps/popup/components/Navigation/QuickSettings"

let setOpen: (v: boolean) => void = () => {}
let setDrawer: (v: boolean) => void = () => {}
const Harness = () => {
  setOpen = useQuickSettingsOpenClose().setIsOpen
  setDrawer = useAutoLockDrawerOpenClose().setIsOpen
  return <BottomNav />
}

const z = (el: Element | null | undefined) => {
  const m = el?.className.toString().match(/(?:^|\s)z-(\d+)(?:\s|$)/)
  if (!m) throw new Error(`no z-index class on ${el?.outerHTML.slice(0, 120)}`)
  return Number(m[1])
}

const mount = () =>
  render(
    <Subscribe>
      <MemoryRouter initialEntries={["/portfolio"]}>
        <Harness />
      </MemoryRouter>
    </Subscribe>
  )

afterEach(() => {
  act(() => {
    setDrawer(false)
    setOpen(false)
  })
  cleanup()
})

test("open: the Settings panel and the nav are above the dimming layer", async () => {
  const view = mount()
  await act(async () => setOpen(true))
  const overlay = view.container.querySelector('[role="presentation"]')
  const panel = view.getByText("Settings").closest("div.rounded")
  const navLayer = panel?.parentElement
  expect(overlay).not.toBeNull()
  expect(navLayer?.contains(view.getByText("Close"))).toBe(true)
  expect(z(navLayer)).toBeGreaterThan(z(overlay))
})

test("closed: the nav stays on its low layer, below what scrolls", async () => {
  const view = mount()
  const navLayer = view.getByText("Fullscreen").closest("div.absolute")
  expect(view.container.querySelector('[role="presentation"]')).toBeNull()
  expect(z(navLayer)).toBe(5)
})

test("the auto-lock drawer, opened from the panel, is above the dimming layer and the nav", async () => {
  const view = mount()
  await act(async () => setOpen(true))
  await act(async () => setDrawer(true))
  const overlay = view.container.querySelector('[role="presentation"]')
  const navLayer = view.getByText("Close").closest("div.absolute")
  const drawer = document.body.querySelector(".shadow-2xl")
  expect(drawer?.textContent).toContain("Lock Silt Wallet when you haven't used it for this long")
  expect(z(drawer)).toBeGreaterThan(z(overlay))
  expect(z(drawer)).toBeGreaterThan(z(navLayer))
})
