// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 section A: the second Confirm step. It shows by default; turning it off asks first; no site
// can reach it; the review's guards still stop a transaction with it off.

import { readFileSync } from "node:fs"
import path from "node:path"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

// The setting, as the wallet's own settings store would give it.
const settings: Record<string, unknown> = {}
const listeners = new Set<() => void>()
const setSetting = (key: string, value: unknown) => {
  settings[key] = value
  for (const f of listeners) f()
}
vi.mock("@ui/state/settings", async () => {
  const { useSyncExternalStore } = await import("react")
  const subscribe = (f: () => void) => {
    listeners.add(f)
    return () => listeners.delete(f)
  }
  const useSettingValue = (key: string) => useSyncExternalStore(subscribe, () => settings[key])
  return {
    useSettingValue,
    useSetting: (key: string) => [useSettingValue(key), (v: unknown) => setSetting(key, v)],
  }
})
vi.mock("@ui/components/Drawer", () => ({
  Drawer: ({ isOpen, children }: { isOpen: boolean; children: ReactNode }) =>
    isOpen ? <div>{children}</div> : null,
}))
vi.mock("@ui/components/Modal", () => ({
  Modal: ({ isOpen, children }: { isOpen: boolean; children: ReactNode }) =>
    isOpen ? <div>{children}</div> : null,
}))
vi.mock("@ui/components/ModalDialog", () => ({
  ModalDialog: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}))
vi.mock("@ui/apps/dashboard/layout", () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))
vi.mock("@ui/domains/Settings/AvatarTypeSelect", () => ({ AvatarTypeSelect: () => null }))
vi.mock("@ui/components/Notifications", () => ({ notify: vi.fn() }))
vi.mock("@common/log", () => ({ log: { error: vi.fn() } }))
vi.mock("@ui/api", () => ({ api: {} }))

const { confirmStepOn } = await import("@ui/domains/Transactions/ConfirmStep")
const { SiltReviewButton } = await import(
  "@ui/domains/Staking/Bittensor/components/SiltReviewButton"
)
const { GeneralPage } = await import("@ui/apps/dashboard/routes/Settings/GeneralPage")

// the tests run from apps/extension
const src = (p: string) => readFileSync(path.resolve(process.cwd(), "src", p), "utf8")

beforeEach(() => {
  for (const k of Object.keys(settings)) delete settings[k]
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

// biome-ignore lint/suspicious/noExplicitAny: a review with only what the button reads
const review = (more: Record<string, unknown> = {}): any => ({
  submit: vi.fn(async () => ({ hash: "0x01" })),
  canSubmit: true,
  isSubmitting: false,
  blocked: undefined,
  error: undefined,
  unconfirmed: [],
  canStartAgain: false,
  startAgain: vi.fn(),
  description: { title: "Stake 5 SILT" },
  ...more,
})
const clickSign = async () => {
  await act(async () => {
    vi.advanceTimersByTime(600)
  })
  await act(async () => {
    fireEvent.click(screen.getByText("Stake"))
  })
}

test("on by default: a new wallet's setting, and a missing setting, both mean on", async () => {
  const store = src("core/domains/app/store.settings.ts")
  expect(store).toMatch(/confirmEveryTransaction: true,/)
  expect(confirmStepOn(undefined)).toBe(true)
  expect(confirmStepOn(true)).toBe(true)
  expect(confirmStepOn("false")).toBe(true)
  expect(confirmStepOn(false)).toBe(false)
})

test("fail-first: the step shows by default, and nothing is signed until Confirm", async () => {
  const r = review()
  const onSent = vi.fn()
  render(<SiltReviewButton review={r} label="Stake" onSent={onSent} />)
  await clickSign()
  expect(screen.getByTestId("confirm-step").textContent).toContain("Stake 5 SILT")
  expect(r.submit).not.toHaveBeenCalled()
  await act(async () => {
    fireEvent.click(screen.getByTestId("confirm-step-confirm"))
  })
  expect(r.submit).toHaveBeenCalledTimes(1)
  expect(screen.queryByTestId("confirm-step")).toBeNull()
})

test("Back (and Enter) signs nothing", async () => {
  const r = review()
  render(<SiltReviewButton review={r} label="Stake" onSent={vi.fn()} />)
  await clickSign()
  await act(async () => {
    fireEvent.submit(screen.getByTestId("confirm-step"))
  })
  expect(screen.queryByTestId("confirm-step")).toBeNull()
  expect(r.submit).not.toHaveBeenCalled()
})

test("turned off, it signs straight from the review", async () => {
  setSetting("confirmEveryTransaction", false)
  const r = review()
  render(<SiltReviewButton review={r} label="Stake" onSent={vi.fn()} />)
  await clickSign()
  expect(screen.queryByTestId("confirm-step")).toBeNull()
  expect(r.submit).toHaveBeenCalledTimes(1)
})

test("guards still stop it with the step off", async () => {
  setSetting("confirmEveryTransaction", false)
  const r = review({ unconfirmed: ["5Stranger"] })
  render(<SiltReviewButton review={r} label="Stake" onSent={vi.fn()} />)
  await clickSign()
  expect(screen.getByTestId("review-blocked").textContent).toContain("Silt doesn't know")
  expect((screen.getByText("Stake").closest("button") as HTMLButtonElement).disabled).toBe(true)
  expect(r.submit).not.toHaveBeenCalled()
})

test("fail-first: turning it off in Settings asks first; Keep it on changes nothing", async () => {
  render(<GeneralPage />)
  const toggle = screen.getByTestId("confirm-twice-toggle") as HTMLInputElement
  expect(toggle.checked).toBe(true)
  await act(async () => {
    fireEvent.click(toggle)
  })
  expect(screen.getByTestId("confirm-twice-off")).toBeTruthy()
  expect(settings.confirmEveryTransaction).toBeUndefined()
  await act(async () => {
    fireEvent.click(screen.getByText("Keep it on"))
  })
  expect(screen.queryByTestId("confirm-twice-off")).toBeNull()
  expect(settings.confirmEveryTransaction).toBeUndefined()
  await act(async () => {
    fireEvent.click(screen.getByTestId("confirm-twice-toggle"))
  })
  await act(async () => {
    fireEvent.click(screen.getByTestId("confirm-twice-off-yes"))
  })
  expect(settings.confirmEveryTransaction).toBe(false)
})

test("turning it back on needs no confirmation", async () => {
  setSetting("confirmEveryTransaction", false)
  render(<GeneralPage />)
  const toggle = screen.getByTestId("confirm-twice-toggle") as HTMLInputElement
  expect(toggle.checked).toBe(false)
  await act(async () => {
    fireEvent.click(toggle)
  })
  expect(screen.queryByTestId("confirm-twice-off")).toBeNull()
  expect(settings.confirmEveryTransaction).toBe(true)
})

test("every signing screen asks it: sends, stakes, swaps and site requests", () => {
  for (const f of [
    "ui/domains/Transactions/SapiSendButton.tsx",
    "ui/domains/Staking/Bittensor/components/SiltReviewButton.tsx",
    "ui/domains/Swap/components/SwapConfirmActions.tsx",
    "ui/apps/popup/pages/Sign/substrate/FooterContent.tsx",
  ]) {
    const s = src(f)
    expect(s, f).toContain("useConfirmStep(")
    expect(s, f).toContain("await confirmStep.ask(")
    expect(s, f).toContain("{confirmStep.drawer}")
  }
})

test("no site can reach it: not in capabilities, the page API, the site service or any message", () => {
  for (const f of [
    "common/siltDapp.ts",
    "core/domains/dapp/service.ts",
    "core/domains/dapp/types.ts",
    "core/domains/dapp/handler.ts",
    "../entrypoints/silt-page.content.ts",
    "../entrypoints/silt-bridge.content.ts",
  ]) {
    const s = src(f)
    expect(s, f).not.toMatch(/confirmEveryTransaction|confirm-?step/i)
  }
})
