import { bind } from "@react-rxjs/core"
import type { Balances } from "@talismn/balances"
import type { TokenId } from "@talismn/chaindata-provider"
import { formatPriceValue } from "@ui/silt/chain/units"
import { isSilt } from "@ui/silt/tokens"
import { useToken } from "@ui/state/chaindata"
import { selectedCurrency$ } from "@ui/state/settings"
import { getTokenRates$ } from "@ui/state/tokenRates"
import { cn } from "@ui/util/cn"
import type { FC } from "react"
import { combineLatest, map } from "rxjs"

const [useDisplayAssetPrice] = bind(
  (tokenId: TokenId | null | undefined, balances: Balances | null | undefined) =>
    combineLatest([getTokenRates$(tokenId), selectedCurrency$]).pipe(
      map(([rates, currency]) => {
        if (!tokenId || isSilt(tokenId)) return null

        let rate = rates?.[currency]

        // some token rates aren't stored in the global token rates map (e.g. substrate-dtao tokens) and must be picked from balance object
        if (!rate && balances) rate = balances.find({ tokenId })?.each[0]?.rates?.[currency]

        if (!rate) return null

        const rawChange24h = rate.change24h
          ? new Intl.NumberFormat("en-US", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
              style: "percent",
              signDisplay: "always",
            }).format(rate.change24h / 100)
          : undefined

        // we dont want a sign (which is used for color check) if change displays as +0.0% or -0.0%
        const change24h = rawChange24h?.length
          ? rawChange24h.slice(1) === "0.00%"
            ? "0.00%"
            : rawChange24h
          : undefined

        const changeClassName = getPriceChangeClassName(change24h)

        return {
          text: `${formatPriceValue(rate.price)} SILT`,
          change24h,
          changeClassName,
        }
      })
    )
)

export const AssetPrice: FC<{
  tokenId: TokenId | null | undefined
  balances: Balances | null | undefined
  as?: "div" | "span"
  className?: string
  priceClassName?: string
  changeClassName?: string
  noChange?: boolean
}> = ({
  as: Container = "div",
  tokenId,
  balances,
  noChange,
  className,
  priceClassName,
  changeClassName,
}) => {
  const price = useDisplayAssetPrice(tokenId, balances)
  const token = useToken(tokenId)

  if (!price) return null

  return (
    <Container className={cn("whitespace-nowrap", className)}>
      <span className={priceClassName}>
        1 {token?.symbol} = {price.text}{" "}
      </span>
      {!noChange && price.change24h ? (
        <span className={cn(price.changeClassName, changeClassName)}>{price.change24h}</span>
      ) : null}
    </Container>
  )
}

const getPriceChangeClassName = (change24h: string | undefined) => {
  switch (change24h?.[0]) {
    case "+":
      return "text-price-up"
    case "-":
      return "text-price-down"
    case "0": // 0.0%
      return "text-body-inactive"
    default:
      return null
  }
}
