export const formatPrice = (price: number, currency: string, compact: boolean) => {
  // SILT isn't an ISO currency, which is all Intl's currency style takes
  const isSilt = currency === "silt"

  const formatted = Intl.NumberFormat(undefined, {
    ...(!isSilt && {
      style: "currency",
      currency,
      currencyDisplay: currency === "usd" ? "narrowSymbol" : "symbol",
    }),
    minimumSignificantDigits: 3,
    maximumSignificantDigits: compact ? (price < 1 ? 3 : 4) : undefined,
    roundingPriority: compact ? "auto" : "morePrecision",
    notation: compact ? "compact" : "standard",
  }).format(price)

  return isSilt ? `${formatted} SILT` : formatted
}
