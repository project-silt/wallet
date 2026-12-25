import { compactNumber } from "@ui/silt/format"
import type { Time } from "lightweight-charts"

const RAO_PER_TAO = 1_000_000_000n

/**
 * Convert a rao-encoded string (or bigint) to a TAO number for display.
 *
 * Uses BigInt arithmetic for the integer part so precision is preserved
 * for amounts > Number.MAX_SAFE_INTEGER rao (~9 007 199 TAO).
 */
export const raoToTao = (value: string | bigint | null | undefined): number => {
  if (value === null || value === undefined) return 0
  try {
    const bi = typeof value === "bigint" ? value : BigInt(value)
    const sign = bi < 0n ? -1 : 1
    const abs = bi < 0n ? -bi : bi
    const integerPart = abs / RAO_PER_TAO
    const remainder = abs % RAO_PER_TAO
    return sign * (Number(integerPart) + Number(remainder) / 1e9)
  } catch {
    // If BigInt parsing fails, fall back to Number parsing
    const n = Number(value)
    return Number.isFinite(n) ? n / 1e9 : 0
  }
}

/** An aggregate (volume, market cap, supply): the one format of SILT-NUMBER-FORMAT.md. */
export const formatCompactNumber = (num: number): string => compactNumber(num)

const chartTimeToDate = (time: Time): Date => {
  if (typeof time === "number") return new Date(time * 1000)
  if (typeof time === "string") return new Date(time)
  return new Date(time.year, time.month - 1, time.day)
}

export const formatLocalChartTime = (time: Time): string => {
  const date = chartTimeToDate(time)
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
}

/**
 * Tick-mark formatter for x-axis labels.
 * Converts UTC timestamps to local time so axis labels match the tooltip.
 *
 * tickMarkType values from lightweight-charts:
 *   0 = Year, 1 = Month, 2 = DayOfMonth, 3 = Time, 4 = TimeWithSeconds
 */
export const formatLocalTickMark = (time: Time, tickMarkType: number): string => {
  const date = chartTimeToDate(time)
  switch (tickMarkType) {
    case 0: // Year
      return date.toLocaleString(undefined, { year: "numeric" })
    case 1: // Month
      return date.toLocaleString(undefined, { month: "short", year: "numeric" })
    case 2: // DayOfMonth
      return date.toLocaleString(undefined, { month: "short", day: "2-digit" })
    case 3: // Time
      return date.toLocaleString(undefined, { hour: "2-digit", minute: "2-digit" })
    case 4: // TimeWithSeconds
      return date.toLocaleString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    default:
      return date.toLocaleString(undefined, { month: "short", day: "2-digit" })
  }
}
