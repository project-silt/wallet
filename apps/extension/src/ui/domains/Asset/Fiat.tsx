import type { BalanceFormatter } from "@talismn/balances"
import type { TokenRateCurrency } from "@talismn/token-rates"
import type { Prettify } from "@talismn/util"
import { useRevealableBalance } from "@ui/hooks/useRevealableBalance"
import { priceNumber } from "@ui/silt/format"
import { Live } from "@ui/silt/LiveNumber"
import { useBalancesReadStatus } from "@ui/state/balances"
import { useSelectedCurrency } from "@ui/state/settings"
import { cn } from "@ui/util/cn"
import { formatBalance } from "@ui/util/formatBalance"
import { formatFiat } from "@ui/util/formatFiat"
import React, { type FC, useCallback, useMemo } from "react"

type FiatProps = {
  amount?: number | BalanceFormatter | null
  className?: string
  as?: "span" | "div"
  currencyDisplay?: Intl.NumberFormatOptions["currencyDisplay"]
  isBalance?: boolean
  noCountUp?: boolean
  forceCurrency?: TokenRateCurrency
  compact?: boolean
  /** what a subnet's tokens are worth at the last price: marked with ≈, as that can change */
  isEstimate?: boolean
}

type DisplayValueProps = {
  amount: number
  currency?: Intl.NumberFormatOptions["currency"]
  currencyDisplay?: Intl.NumberFormatOptions["currencyDisplay"]
  isBalance?: boolean
  noCountUp?: boolean
}

export const Fiat = ({
  amount,
  className,
  currencyDisplay,
  isBalance = false,
  noCountUp = false,
  forceCurrency,
  compact,
  isEstimate,
}: FiatProps) => {
  const { refReveal, isRevealable, isRevealed, isHidden, effectiveNoCountUp } =
    useRevealableBalance(isBalance, noCountUp)

  const selectedCurrency = useSelectedCurrency()
  const currency = forceCurrency ?? selectedCurrency

  // null when the price of the token isn't known
  const value = typeof amount === "number" ? amount : amount?.fiat(currency)
  const render = amount !== null && amount !== undefined
  const isPriced = typeof value === "number"

  // an unread balance is unknown, not 0
  const readStatus = useBalancesReadStatus()
  const unread = isBalance && readStatus !== "live"

  return (
    <span
      ref={refReveal}
      className={cn(
        "fiat whitespace-nowrap",
        isRevealable && "balance-revealable",
        isRevealed && "balance-reveal",
        className
      )}
    >
      {render && unread && (readStatus === "failed" ? "–" : "…")}
      {render && !unread && !isPriced && "–"}
      {render && !unread && isPriced && isEstimate && "≈ "}
      {render && !unread && isPriced && (
        <DisplayValue
          amount={isHidden ? 0 : value}
          currency={currency}
          currencyDisplay={currencyDisplay}
          isBalance={isBalance}
          noCountUp={effectiveNoCountUp}
          compact={compact}
        />
      )}
    </span>
  )
}

// Memoize to smooth up the count up animation
const DisplayValue = React.memo(
  ({
    amount,
    currency,
    currencyDisplay,
    isBalance,
    noCountUp,
    compact,
  }: DisplayValueProps & { compact?: boolean }) => {
    const decimalPlacesCount = getDecimalPlacesCount(amount)
    // for non balances (ie: prices), display 3 meaningful digits starting from the first non-zero digit => decimalPlacesCount + 2
    const decimalPlaces =
      amount !== 0 && !isBalance && decimalPlacesCount > 1 ? decimalPlacesCount + 2 : 2

    const format = useCallback(
      (amount = 0) => {
        // a very small price keeps its digits; every other amount of SILT is written one way
        if (currency === "silt" && (isBalance || !amount)) return `${formatBalance(amount)} SILT`
        // a price in SILT follows the price rule: 4 significant digits (W7, F-3)
        if (currency === "silt") return `${priceNumber(amount)} SILT`
        if (amount > 0 && isBalance && amount < 0.01)
          return `< ${formatFiat(0.01, { currency, currencyDisplay, minimumDecimalPlaces: 2, compact })}`

        return formatFiat(amount, {
          currency,
          currencyDisplay,
          minimumDecimalPlaces: decimalPlaces,
          compact,
        })
      },
      [currency, currencyDisplay, decimalPlaces, isBalance, compact]
    )
    const formatted = useMemo(() => format(amount), [format, amount])

    if (noCountUp || formatted.startsWith("<")) return <>{formatted}</>
    // counts to a new value in 0.4 s, tabular digits, never narrower (siltapp's Live, 4.4.3)
    return <Live>{formatted}</Live>
  }
)
DisplayValue.displayName = "DisplayValue"

/**
 * Gets the decimalPlacesCount for a number.
 *
 * For any numbers between -1 and 1, decimalPlacesCount represents the first non-zero decimal place.
 * So for 0.1, decimalPlacesCount is 1. For 0.01, it is 2. For 0.001 it is 3. For 0.0001 it is 4, etc.
 *
 * For any numbers less than -1 or greater than 1, decimalPlacesCount is 0.
 *
 * Some more examples:
 *
 *     Input  - Output
 *     ****** - ******
 *     99.000 - 0
 *      1.000 - 0
 *      0.100 - 1
 *      0.069 - 2
 *      0.009 - 3
 *     -0.009 - 3
 *     -0.069 - 2
 *     -0.100 - 1
 *     -1.000 - 0
 */
const getDecimalPlacesCount = (amount: number) =>
  Math.abs(Math.min(0, Math.floor(Math.log10(Math.abs(amount)))))

type FiatFromUsdProps = Prettify<Omit<FiatProps, "amount"> & { amount: number | null | undefined }>

export const FiatFromUsd: FC<FiatFromUsdProps> = (props) => {
  return <Fiat {...props} />
}
