// SPDX-License-Identifier: GPL-3.0-or-later
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { formatDaily, HIGH_DAILY_TIP, isHighDaily } from "@ui/silt/chain/stakeReturn"
import { Live } from "@ui/silt/LiveNumber"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

/**
 * A daily return from a yearly fraction, written as siltapp writes it ("≈ 6.84% a day"). Above 1%
 * a day a small ⓘ says why it is high (siltapp DailyYield).
 */
export const DailyYield: FC<{ yearly: number | null | undefined; suffix?: string }> = ({
  yearly,
  suffix,
}) => {
  const { t } = useTranslation()
  return (
    <span className="tabular-nums">
      <Live>{formatDaily(yearly, suffix)}</Live>
      {isHighDaily(yearly) && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              // biome-ignore lint/a11y/noNoninteractiveTabindex: the note must be reachable by keyboard
              tabIndex={0}
              role="img"
              aria-label={t(HIGH_DAILY_TIP)}
              className="ml-1 cursor-help text-body-secondary text-xs hover:text-body"
            >
              ⓘ
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-[min(92vw,30rem)]">{t(HIGH_DAILY_TIP)}</TooltipContent>
        </Tooltip>
      )}
    </span>
  )
}
