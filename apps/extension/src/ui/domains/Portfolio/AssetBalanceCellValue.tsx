import { LockIcon } from "@talismn/icons"
import type { BalancesStatus } from "@ui/hooks/useBalancesStatus"
import { SILT } from "@ui/silt/tokens"
import { cn } from "@ui/util/cn"
import type BigNumber from "bignumber.js"
import type { ReactNode } from "react"
import { Fiat } from "../Asset/Fiat"
import { Tokens } from "../Asset/Tokens"
import { StaleBalancesIcon } from "./StaleBalancesIcon"

type Props = {
  locked?: boolean
  tokens: BigNumber | number
  fiat: number | null
  symbol: string
  render?: boolean
  className?: string
  tooltip?: ReactNode
  balancesStatus?: BalancesStatus
  noCountUp?: boolean
  /** decimals, the same as the numbers beside it */
  fixed?: number
  /** a line under the amount, e.g. what a staked holding earns a day */
  extra?: ReactNode
}

export const AssetBalanceCellValue = ({
  locked,
  tokens,
  fiat,
  symbol,
  render = true,
  className,
  tooltip,
  balancesStatus,
  noCountUp,
  fixed,
  extra,
}: Props) => {
  if (!render) return null
  return (
    <div
      className={cn(
        "flex h-16.5 flex-col items-end justify-center gap-2 whitespace-nowrap p-8 text-right",
        !!extra && "h-auto min-h-16.5",
        className
      )}
    >
      <div
        className={cn(
          "flex items-center justify-end gap-2",
          locked ? "text-body-secondary" : "text-body"
        )}
      >
        {/* before the number, as in the column's title: the numbers end at the same edge */}
        {locked ? <LockIcon className="lock shrink-0" /> : null}
        {/* the tip is the number's own, with the exact amount: the stale mark and the line below
            have their own (4.5.0) */}
        <div>
          <Tokens
            amount={tokens}
            symbol={symbol}
            isBalance
            noCountUp={noCountUp}
            fixed={fixed}
            tooltipLabel={tooltip}
          />
        </div>
        {balancesStatus?.status === "stale" ? (
          <div className="pb-1">
            <StaleBalancesIcon staleChains={balancesStatus.staleChains} />
          </div>
        ) : null}
      </div>
      {/* a SILT amount is its own value */}
      {symbol !== SILT && (
        <div>
          {fiat === null ? "–" : <Fiat amount={fiat} isBalance isEstimate noCountUp={noCountUp} />}
        </div>
      )}
      {extra}
    </div>
  )
}
