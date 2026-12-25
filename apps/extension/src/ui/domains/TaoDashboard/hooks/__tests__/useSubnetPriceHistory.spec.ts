import { describe, expect, it, vi } from "vitest"

vi.mock("@ui/silt/hooks", () => ({}))

import { summarizeCandles } from "../useSubnetPriceHistory"

const DAY = 86_400
const NOW = 100 * DAY
const candle = (daysAgo: number, close: number, volume = 1) => ({
  time: NOW - daysAgo * DAY,
  open: close,
  high: close,
  low: close,
  close,
  volume,
})

describe("summarizeCandles", () => {
  it("compares with the last trade before the period", () => {
    const r = summarizeCandles([candle(20, 5), candle(8, 2), candle(3, 3), candle(1, 4)], "1w", NOW)
    expect(r.priceChange).toBe(100)
    expect(r.volume).toBe(2)
    expect(r.closes7d).toEqual([3, 4])
  })

  it("has no change when the first trade is inside the period", () => {
    expect(summarizeCandles([candle(3, 3), candle(1, 4)], "1w", NOW).priceChange).toBeNull()
  })

  it("has no change and no volume without trades", () => {
    expect(summarizeCandles([], "1m", NOW)).toEqual({ priceChange: null, volume: 0, closes7d: [] })
  })
})
