// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
import { cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"

const siltPreviewAccount = vi.fn(async ({ curve }: { curve: string }) => ({
  address: curve === "silt-mldsa65" ? "5new" : "5mined",
}))
vi.mock("@ui/api", () => ({ api: { siltPreviewAccount } }))
const asked: (string | undefined)[] = []
vi.mock("./hooks", () => ({
  useAccountOnChain: (address?: string) => {
    asked.push(address)
    return { data: { silt: 5n, isUsed: true }, isLoading: false }
  },
}))
const lookedUp: string[] = []
vi.mock("./earlierAccount", () => ({
  useEarlierUse: (list: string[]) => {
    lookedUp.push(...list)
    return Object.fromEntries(list.map((a) => [a, { state: "lost" }]))
  },
}))
const { usePhraseAccount } = await import("./usePhraseAccount")

const WORDS = `${"abandon ".repeat(23)}art`
afterEach(() => {
  cleanup()
  asked.length = 0
  lookedUp.length = 0
  siltPreviewAccount.mockClear()
})

test("the usual import holds one account, and never asks about another", async () => {
  const h = renderHook(() => usePhraseAccount(WORDS, "silt-mldsa65"))
  await waitFor(() => expect(h.result.current?.address).toBe("5new"))
  expect(siltPreviewAccount.mock.calls.map(([r]) => r.curve)).toEqual(["silt-mldsa65"])
  expect(asked).not.toContain("5mined")
  expect(lookedUp).toEqual([])
  expect(h.result.current?.use).toBeUndefined()
})

test("the mining account says whether it can be used", async () => {
  const h = renderHook(() => usePhraseAccount(WORDS, "silt-legacy-mldsa65"))
  await waitFor(() => expect(h.result.current?.address).toBe("5mined"))
  expect(asked).not.toContain("5new")
  expect(h.result.current?.use).toEqual({ state: "lost" })
})

test("words that aren't valid hold nothing", () => {
  const h = renderHook(() => usePhraseAccount("abandon abandon", "silt-mldsa65"))
  expect(h.result.current).toBeUndefined()
  expect(siltPreviewAccount).not.toHaveBeenCalled()
})
