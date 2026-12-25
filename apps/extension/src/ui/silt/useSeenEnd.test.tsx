// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
import { act, renderHook } from "@testing-library/react"
import { expect, test, vi } from "vitest"
import { useSeenEnd } from "./useSeenEnd"

const watching = new Set<(entries: { isIntersecting: boolean }[]) => void>()
vi.stubGlobal(
  "IntersectionObserver",
  class {
    f: (entries: { isIntersecting: boolean }[]) => void
    constructor(f: (entries: { isIntersecting: boolean }[]) => void) {
      this.f = f
    }
    observe = () => watching.add(this.f)
    disconnect = () => watching.delete(this.f)
  }
)
const onScreen = (isIntersecting: boolean) =>
  act(() => {
    for (const f of watching) f([{ isIntersecting }])
  })

test("SD-3: the end only counts once the details are complete, and again after they change", () => {
  const end = { current: document.createElement("div") }
  const h = renderHook(({ complete }) => useSeenEnd(end, complete), {
    initialProps: { complete: false },
  })
  onScreen(true)
  expect(h.result.current).toBe(false)
  h.rerender({ complete: true })
  onScreen(false)
  expect(h.result.current).toBe(false)
  onScreen(true)
  expect(h.result.current).toBe(true)
  h.rerender({ complete: false })
  expect(h.result.current).toBe(false)
  h.rerender({ complete: true })
  expect(h.result.current).toBe(false)
})
