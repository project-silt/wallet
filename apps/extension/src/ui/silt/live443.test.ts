// SPDX-License-Identifier: GPL-3.0-or-later
// 4.4.3 (d): calmer live numbers, as siltapp e125685. How often each read runs, how a failed read
// is tried again, and that the same numbers keep the same object.
import { readFileSync } from "node:fs"
import { describe, expect, test, vi } from "vitest"
import { countAt, countable, easeOut } from "./countText"
import {
  keepSame,
  keepWhileSameKey,
  LIVE,
  RETRY,
  RETRY_DELAYS,
  STALE,
  same,
  UPDATING,
  UPDATING_AFTER,
} from "./live"

vi.mock("./hooks", () => ({ getClient: vi.fn() }))
const { readWithRetry } = await import("./streams")

describe("how often", () => {
  test("own numbers stay quick; figures every 30 s; slow ones every minute", () => {
    expect(LIVE).toEqual({ own: 6_000, figures: 30_000, slow: 60_000 })
  })

  test("every chain read in hooks.ts has a kind, and the account's own reads are quick", () => {
    // read the source, so a new read can't slip in without one
    const src = readFileSync(new URL("./hooks.ts", import.meta.url), "utf8")
    const names = [...src.matchAll(/useChainQuery(?:<[^>]*>)?\(\s*"([A-Za-z]+)"/g)].map((m) => m[1])
    expect(names.length).toBeGreaterThan(10)
    const table = src.slice(src.indexOf("CHAIN_QUERY_KIND"), src.indexOf("function useChainQuery"))
    const kinds = Object.fromEntries(
      [...table.matchAll(/^\s+([A-Za-z]+): "(own|figures|slow)",$/gm)].map((m) => [m[1], m[2]])
    )
    for (const n of names) expect(kinds[n], n).toMatch(/^(own|figures|slow)$/)
    for (const n of ["balance", "onChain", "positions", "offers", "stakingAccount"])
      expect(kinds[n]).toBe("own")
    for (const n of ["subnets", "book", "last", "lastPrices", "validators", "stakingChain"])
      expect(kinds[n]).toBe("figures")
    expect(kinds.eraRewards).toBe("slow")
  })

  test("no screen keeps its own number: every interval in the wallet comes from LIVE", () => {
    const files = [
      "../domains/Staking/Bond/BondValidatorPicker.tsx",
      "../domains/Staking/shared/useGetStakeInfo.ts",
      "../domains/Staking/shared/useStakingTerms.ts",
      "../domains/Staking/hooks/bittensor/useAlphaPositions.ts",
      "../domains/Staking/hooks/bittensor/useSubnetValidatorYields.ts",
      "../domains/Staking/hooks/bittensor/dTao/useGetSubnets.ts",
      "../domains/Staking/Unbond/useUnbondButton.ts",
      "../domains/Staking/hooks/bittensor/useGetBittensorColdkeyLock.ts",
      "../domains/Staking/Payout/useUnpaidRewards.ts",
      "../domains/Swap/components/OrderOutlook.tsx",
      "../domains/Swap/hooks/useOpenOrders.ts",
      "../domains/TaoDashboard/hooks/useSubnetPriceHistory.ts",
      "../domains/SendFunds/useSendFundsTransactionDot.ts",
      "./useHoldingReturns.ts",
      "./useSubnetTools.ts",
    ]
    for (const f of files) {
      const src = readFileSync(new URL(f, import.meta.url), "utf8")
      expect(src, f).not.toMatch(/refetchInterval: \d/)
      expect(src, f).toMatch(/LIVE\.(own|figures|slow)/)
    }
  })
})

describe("trying again", () => {
  test("three tries: again after 2 s, then 5 s, as siltapp", () => {
    expect(RETRY_DELAYS).toEqual([2_000, 5_000])
    expect(RETRY.retry).toBe(2)
    expect([0, 1].map(RETRY.retryDelay)).toEqual([2_000, 5_000])
  })

  test("a read that fails twice and then answers gives the answer", async () => {
    let n = 0
    const read = vi.fn(async () => {
      if (++n < 3) throw new Error("no answer")
      return 42
    })
    await expect(readWithRetry(read, [1, 1])).resolves.toBe(42)
    expect(read).toHaveBeenCalledTimes(3)
  })

  test("three failures: the last error, and no fourth try", async () => {
    let n = 0
    const read = vi.fn(async () => {
      throw new Error(`fail ${++n}`)
    })
    await expect(readWithRetry(read, [1, 1])).rejects.toThrow("fail 3")
    expect(read).toHaveBeenCalledTimes(3)
  })

  test("the waits are 2 s and 5 s", async () => {
    vi.useFakeTimers()
    let n = 0
    const p = readWithRetry(async () => {
      if (++n < 3) throw new Error("x")
      return "ok"
    })
    await vi.advanceTimersByTimeAsync(1_999)
    expect(n).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(n).toBe(2)
    await vi.advanceTimersByTimeAsync(4_999)
    expect(n).toBe(2)
    await vi.advanceTimersByTimeAsync(1)
    await expect(p).resolves.toBe("ok")
    vi.useRealTimers()
  })
})

describe("the same numbers keep the same object", () => {
  test("bigints and Maps are compared by value", () => {
    expect(same({ a: 1n, m: new Map([[1, 2n]]) }, { a: 1n, m: new Map([[1, 2n]]) })).toBe(true)
    expect(same({ a: 1n }, { a: 2n })).toBe(false)
    expect(same(null, { a: 1 })).toBe(false)
  })

  test("keepSame gives back the old object when nothing changed", () => {
    const old = { free: 5n, list: [1, 2] }
    expect(keepSame(old, { free: 5n, list: [1, 2] })).toBe(old)
    const next = { free: 6n, list: [1, 2] }
    expect(keepSame(old, next)).toBe(next)
    expect(keepSame(undefined, next)).toBe(next)
  })
})

describe("keep the last answer while reading again", () => {
  const key = ["silt", "success", "testnet", "0xg", "balance", "5Abc"]
  test("only the connection's status changed: the last answer stays", () => {
    const keep = keepWhileSameKey(key, [1])
    expect(keep(10n, { queryKey: ["silt", "loading", "testnet", "0xg", "balance", "5Abc"] })).toBe(
      10n
    )
  })
  test("another account or network: never another one's numbers", () => {
    const keep = keepWhileSameKey(key, [1])
    expect(keep(10n, { queryKey: ["silt", "success", "testnet", "0xg", "balance", "5Xyz"] })).toBe(
      undefined
    )
    expect(keep(10n, { queryKey: ["silt", "success", "mainnet", "0xg", "balance", "5Abc"] })).toBe(
      undefined
    )
    expect(keep(undefined, { queryKey: key })).toBe(undefined)
    expect(keep(10n, undefined)).toBe(undefined)
  })
})

describe("the notes, word for word as siltapp", () => {
  test("texts and the 1.5 s wait", () => {
    expect(STALE).toBe("Couldn’t update just now. These are the last numbers we read.")
    expect(UPDATING).toBe("Updating…")
    expect(UPDATING_AFTER).toBe(1_500)
  })
})

describe("counting a figure to its new value", () => {
  test("only when the words around the numbers are the same", () => {
    expect(countable("1,234.50 SILT", "1,300.00 SILT")).toBe(true)
    expect(countable("1,234.50 SILT", "1,234.50 SILT")).toBe(false)
    expect(countable("1.50 SILT", "1.50 ORCA")).toBe(false)
    expect(countable("—", "1.50 SILT")).toBe(false)
    expect(countable("≈ 6.84% a day", "≈ 6.81% a day")).toBe(true)
  })

  test("halfway, at the old decimals, grouped as before; the end is the new text exactly", () => {
    expect(countAt("1,000.00 SILT", "2,000.00 SILT", 0.5)).toBe("1,500.00 SILT")
    expect(countAt("1,000.00 SILT", "2,000.00 SILT", 1)).toBe("2,000.00 SILT")
    expect(
      countAt("≈ 0.10% a day · ≈ 1.0000 SN8 a day", "≈ 0.20% a day · ≈ 1.0000 SN8 a day", 0.5)
    ).toBe("≈ 0.15% a day · ≈ 1.0000 SN8 a day")
  })

  test("figures that didn't change stay as they are", () => {
    expect(countAt("5 of 9", "7 of 9", 0.5)).toBe("6 of 9")
  })

  test("ease-out cubic", () => {
    expect(easeOut(0)).toBe(0)
    expect(easeOut(1)).toBe(1)
    expect(easeOut(0.5)).toBeCloseTo(0.875, 10)
  })
})
