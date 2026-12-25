// SPDX-License-Identifier: GPL-3.0-or-later
// "Return now" on the Staking form, as on siltapp's Stake page (Lee, Dec 18; stakeReturn.ts).
import { InfoIcon } from "@talismn/icons"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import {
  AFTER_COMMISSION,
  amountReturn,
  chosenCommission,
  ENTER_AMOUNT,
  perDayLine,
  RETURN_LABEL,
  RETURN_NOTE,
  RETURN_TIP,
  yearlyRate,
} from "@ui/silt/chain/stakeReturn"
import { LiveNote } from "@ui/silt/LiveNote"
import type { FC } from "react"
import { useTranslation } from "react-i18next"
import { DailyYield } from "../shared/DailyYield"
import { useStakeNetwork } from "../shared/useGetStakeInfo"

/** The network's daily return now, after the average commission. */
export const StakeReturnRow: FC = () => {
  const { t } = useTranslation()
  const { data, isLoading, error, live } = useStakeNetwork()
  const yearly = data
    ? yearlyRate(data.rewardPerDay, data.totalStaked, data.averageCommission)
    : null
  return (
    <div className="flex items-start justify-between gap-8" data-testid="return-now">
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex items-center gap-1 whitespace-nowrap leading-none">
            {t(RETURN_LABEL)}
            <InfoIcon />
          </div>
        </TooltipTrigger>
        <TooltipContent className="max-w-[min(92vw,30rem)]">{t(RETURN_TIP)}</TooltipContent>
      </Tooltip>
      <div className="flex flex-col items-end gap-1 text-right">
        {data ? (
          <div className="font-bold text-body">
            <DailyYield yearly={yearly} />
          </div>
        ) : isLoading ? (
          <div className="animate-pulse rounded-xs bg-grey-700 text-grey-700">≈ 0.00% a day</div>
        ) : (
          <div className="text-alert-warn" title={error?.message}>
            {t("Can't be read now")}
          </div>
        )}
        <div className="text-body-secondary">{t(RETURN_NOTE)}</div>
        <LiveNote read={live} />
      </div>
    </div>
  )
}

/**
 * What the amount typed would earn a day at today's numbers: the daily reward × its share of the
 * pool (it joins it), after the chosen validators' commission.
 */
export const StakeAmountReturn: FC<{
  plancks: bigint | null | undefined
  targets: string[] | undefined
}> = ({ plancks, targets }) => {
  const { t } = useTranslation()
  const { data } = useStakeNetwork()
  if (!data) return null
  const chosen = (targets ?? [])
    .map((s) => data.validators.find((v) => v.stash === s))
    .filter((v) => !!v)
  // a validator that is waiting earns nothing this round: no figure for it
  if (chosen.length && chosen.every((v) => !v.active))
    return (
      <p className="text-body-secondary" data-testid="amount-return">
        {t("None while waiting")}
      </p>
    )
  const r = plancks
    ? amountReturn(
        data.rewardPerDay,
        data.totalStaked,
        plancks,
        chosenCommission(data.validators, targets ?? [])
      )
    : null
  return (
    <div className="rounded-sm bg-grey-850 px-6 py-4" data-testid="amount-return">
      {r ? (
        <>
          <p className="font-bold text-body text-sm tabular-nums">{perDayLine(r.perDay)}</p>
          <p className="mt-1 text-body-secondary">
            <DailyYield yearly={r.yearly} />
            {t(AFTER_COMMISSION)}
          </p>
        </>
      ) : (
        <p className="text-body-secondary">{t(ENTER_AMOUNT)}</p>
      )}
    </div>
  )
}
