import { formatDecimals, MAX_DECIMALS_FORMAT } from "@talismn/util"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { useRevealableBalance } from "@ui/hooks/useRevealableBalance"
import { Live } from "@ui/silt/LiveNumber"
import { cn } from "@ui/util/cn"
import { formatBalance } from "@ui/util/formatBalance"
import BigNumber from "bignumber.js"
import React, { type FC, type ReactNode, useMemo } from "react"

type TokensProps = {
  amount?: string | number | null | BigNumber
  symbol?: string | null
  decimals?: number | null
  className?: string
  as?: "span" | "div"
  noTooltip?: boolean
  noCountUp?: boolean
  isBalance?: boolean
  /** show exactly so many decimals, as the numbers beside it */
  fixed?: number
  /** what the number is, above the exact amount in its tip: one tip, not one inside another */
  tooltipLabel?: ReactNode
}

type DisplayValueProps = {
  amount: string | number | BigNumber
  fixed?: number
  symbol?: string | null
  noCountUp?: boolean
}

// Left-to-Right Mark (LRM) prevents RTL symbols (e.g. Hebrew "פ") from causing bidi text reordering
const LRM = "\u200E"

// Memoize to smooth up the count up animation
const DisplayValue: FC<DisplayValueProps> = React.memo(({ amount, symbol, noCountUp, fixed }) => {
  const num = useMemo(
    () => (BigNumber.isBigNumber(amount) ? amount.toNumber() : Number(amount)),
    [amount]
  )

  const formated = useMemo(() => formatBalance(num, fixed), [num, fixed])

  if (Number.isNaN(num)) return null

  // Append LRM after symbol to anchor RTL characters in LTR context
  const symbolWithLrm = symbol ? `${symbol}${LRM}` : ""

  if (noCountUp || formated.startsWith("<")) return <>{`${formated} ${symbolWithLrm}`.trim()}</>

  // counts to a new value in 0.4 s, tabular digits, never narrower (siltapp's Live, 4.4.3)
  return <Live>{`${formated} ${symbolWithLrm}`.trim()}</Live>
})
DisplayValue.displayName = "DisplayValue"

export const Tokens: FC<TokensProps> = ({
  amount,
  symbol,
  decimals,
  className,
  as: Component = "span",
  noTooltip,
  noCountUp,
  isBalance = false,
  fixed,
  tooltipLabel,
}) => {
  const { refReveal, isRevealable, isRevealed, isHidden, effectiveNoCountUp } =
    useRevealableBalance(isBalance, noCountUp)

  // Append LRM after symbol to anchor RTL characters in LTR context
  const symbolWithLrm = symbol ? `${symbol}${LRM}` : ""

  const tooltipAmount = useMemo(
    () =>
      `${formatDecimals(amount, decimals ?? MAX_DECIMALS_FORMAT, { notation: "standard" })} ${symbolWithLrm}`.trim(),
    [amount, decimals, symbolWithLrm]
  )
  const tooltip = useMemo(
    () =>
      noTooltip ? null : tooltipLabel ? (
        <>
          <div>{tooltipLabel}</div>
          <div>{tooltipAmount}</div>
        </>
      ) : (
        tooltipAmount
      ),
    [noTooltip, tooltipAmount, tooltipLabel]
  )

  const render = amount !== null && amount !== undefined

  return (
    <Component
      ref={refReveal}
      className={cn(
        "tokens",
        isRevealable && "balance-revealable",
        isRevealed && "balance-reveal",
        className
      )}
    >
      {render && (
        <Tooltip placement="bottom-end">
          <TooltipTrigger asChild>
            <span data-amount={tooltipAmount}>
              <DisplayValue
                amount={isHidden ? 0 : amount}
                symbol={symbol}
                noCountUp={effectiveNoCountUp}
                fixed={fixed}
              />
            </span>
          </TooltipTrigger>
          {tooltip && <TooltipContent>{tooltip}</TooltipContent>}
        </Tooltip>
      )}
    </Component>
  )
}
