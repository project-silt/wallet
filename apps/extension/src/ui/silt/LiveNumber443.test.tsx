// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// 4.4.3 (d): a live number counts to its new value in 0.4 s (not on first show, not with reduced
// motion), and the note under the numbers says "Updating…" only after 1.5 s, or that the last
// read failed, with "Try again".
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (s: string) => s }) }))
const { Live } = await import("./LiveNumber")
const { LiveNote } = await import("./LiveNote")

let frames: FrameRequestCallback[] = []
let now = 0
let reduce = false
beforeEach(() => {
  frames = []
  now = 0
  reduce = false
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb))
  vi.stubGlobal("cancelAnimationFrame", () => {
    frames = []
  })
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduce") }))
  vi.spyOn(performance, "now").mockImplementation(() => now)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})
const frame = (at: number) =>
  act(() => {
    now = at
    const run = frames
    frames = []
    for (const f of run) f(at)
  })

describe("Live", () => {
  test("first show: the value, at once, in tabular digits", () => {
    render(<Live>1,000.00 SILT</Live>)
    const el = screen.getByText("1,000.00 SILT")
    expect(el.className).toContain("tabular-nums")
    expect(frames).toHaveLength(0)
  })

  test("a new value counts there in 0.4 s, eased", () => {
    const { rerender } = render(<Live>1,000.00 SILT</Live>)
    rerender(<Live>2,000.00 SILT</Live>)
    expect(screen.getByText("1,000.00 SILT")).toBeTruthy()
    frame(200)
    // ease-out cubic at half time: 87.5% of the way
    expect(screen.getByText("1,875.00 SILT")).toBeTruthy()
    frame(400)
    expect(screen.getByText("2,000.00 SILT")).toBeTruthy()
    expect(frames).toHaveLength(0)
  })

  test("reduced motion: straight to the new value", () => {
    reduce = true
    const { rerender } = render(<Live>1.00 SILT</Live>)
    rerender(<Live>2.00 SILT</Live>)
    expect(screen.getByText("2.00 SILT")).toBeTruthy()
    expect(frames).toHaveLength(0)
  })

  test("other words: no counting, the new text at once", () => {
    const { rerender } = render(<Live>1.00 SILT</Live>)
    rerender(<Live>—</Live>)
    expect(screen.getByText("—")).toBeTruthy()
  })
})

describe("LiveNote", () => {
  test("nothing while a refresh is quick", () => {
    vi.useFakeTimers()
    const { container, rerender } = render(<LiveNote read={{ refreshing: true, stale: false }} />)
    act(() => vi.advanceTimersByTime(1_400))
    expect(container.textContent).toBe("")
    rerender(<LiveNote read={{ refreshing: false, stale: false }} />)
    act(() => vi.advanceTimersByTime(1_000))
    expect(container.textContent).toBe("")
  })

  test("“Updating…” after 1.5 s", () => {
    vi.useFakeTimers()
    render(<LiveNote read={{ refreshing: true, stale: false }} />)
    act(() => vi.advanceTimersByTime(1_500))
    expect(screen.getByText("Updating…")).toBeTruthy()
  })

  test("a failed refresh: the last numbers stay, with Try again", () => {
    const retry = vi.fn()
    render(<LiveNote read={{ refreshing: false, stale: true, retry }} />)
    expect(
      screen.getByText(/Couldn’t update just now\. These are the last numbers we read\./)
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(retry).toHaveBeenCalledOnce()
  })
})
