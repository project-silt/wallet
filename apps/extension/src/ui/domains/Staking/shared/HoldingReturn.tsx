// SPDX-License-Identifier: GPL-3.0-or-later
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import {
  formatDailyPct,
  formatPerDay,
  HIGH_DAILY_TIP,
  HOLDING_TIP,
  isHighDaily,
} from "@ui/silt/chain/stakeReturn"
import type { HoldingReturn as Return } from "@ui/silt/holdingReturns"
import { Live } from "@ui/silt/LiveNumber"
import { cn } from "@ui/util/cn"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

/**
 * What a staked holding earns a day: "≈ 0.13% a day · ≈ 1.2345 SILT a day", with the tip that it
 * is today's rate and no promise, and a note above 1% a day (Lee, Dec 18).
 */
export const HoldingReturn: FC<{
  value: Return | null | undefined
  symbol: string
  className?: string
}> = ({ value, symbol, className }) => {
  const { t } = useTranslation()
  if (!value) return null
  const high = isHighDaily(value.pct * 365)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* one line where it fits; in a narrow column the rate, then the amount below it, each
            whole and right-aligned, so it never runs into the column beside it (Lee, 4.5.0) */}
        <span
          className={cn(
            "inline-flex max-w-full cursor-help flex-wrap justify-end gap-x-[0.3em] text-right text-body-secondary text-xs tabular-nums",
            className
          )}
          data-testid="holding-return"
        >
          <span className="whitespace-nowrap">
            <Live>{`${formatDailyPct(value.pct)} ·`}</Live>
          </span>{" "}
          <span className="whitespace-nowrap">
            <Live>{`≈ ${formatPerDay(value.perDay)} ${symbol} ${t("a day")}`}</Live>
            {high ? " ⓘ" : ""}
          </span>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-[min(92vw,30rem)]">
        {t(HOLDING_TIP)}
        {high ? ` ${t(HIGH_DAILY_TIP)}` : ""}
      </TooltipContent>
    </Tooltip>
  )
}
