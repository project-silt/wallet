// SPDX-License-Identifier: GPL-3.0-or-later
import { beforeEach, expect, test, vi } from "vitest"
import { markSent, wasSent } from "./sentRequests"
import { siteStatus } from "./siteStatus"

beforeEach(() => {
  const data = new Map<string, string>()
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
  })
})

test("a request that was sent is remembered, others aren't", () => {
  expect(wasSent("s1")).toBe(false)
  markSent("s1")
  markSent("s1")
  expect(wasSent("s1")).toBe(true)
  expect(wasSent("s2")).toBe(false)
})

const hash = "0xab" as const

test("an unknown or unread result is told to the site as sent, with the hash and no error", () => {
  const unknown = siteStatus("s1", { status: "unknown", hash, sent: {} as never })
  expect(unknown).toEqual({ id: "s1", status: "submitted", txHash: hash })
  const unread = siteStatus("s1", { status: "unread", hash, blockNumber: 5, blockHash: "0xcd" })
  expect(unread).toMatchObject({ status: "submitted", txHash: hash, blockNumber: 5 })
  expect(unread.error).toBeUndefined()
})

test("only a transaction in no block is told as dropped", () => {
  expect(siteStatus("s1", { status: "expired", hash })).toMatchObject({
    status: "dropped",
    txHash: hash,
    error: { code: "Dropped" },
  })
})

test("a refused transaction is told as failed, with the chain's error", () => {
  const outcome = {
    ok: false,
    error: "Token.FundsUnavailable",
    hash,
    blockHash: "0xcd",
    blockNumber: 5,
    events: [],
  }
  expect(siteStatus("s1", { status: "failed", hash, outcome: outcome as never })).toMatchObject({
    status: "failed",
    error: { code: "ChainError", message: "Token.FundsUnavailable" },
  })
  expect(
    siteStatus("s1", { status: "in-block", hash, outcome: { ...outcome, ok: true } as never })
  ).toMatchObject({ status: "in-block", blockNumber: 5, error: undefined })
})
