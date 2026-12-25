// guess group separator and decimal separator from this number
const testNumber = 1000.1
const parts = new Intl.NumberFormat(undefined).formatToParts(testNumber)

export const fiatDecimalSeparator = parts.find((p) => p.type === "decimal")?.value ?? "."

export const fiatGroupSeparator = parts.find((p) => p.type === "group")?.value ?? ","

type FormatFiatProps = {
  amount?: number
  currency?: Intl.NumberFormatOptions["currency"]
  currencyDisplay?: Intl.NumberFormatOptions["currencyDisplay"]
  minimumDecimalPlaces?: number
  compact?: boolean
}

export const formatFiat = (
  amount = 0,
  { currency, currencyDisplay, minimumDecimalPlaces, compact }: FormatFiatProps = {}
) => {
  const formatOptions: Intl.NumberFormatOptions = {
    ...(currency !== undefined && {
      style: "currency",
      currency,
      currencyDisplay: currencyDisplay ?? (currency === "usd" ? "narrowSymbol" : "symbol"),
      notation: compact ? "compact" : "standard",
    }),

    ...(minimumDecimalPlaces !== undefined && {
      // NOTE: If minimumFractionDigits is set to an integer greater than `20` then it throws the error:
      //       `RangeError: minimumFractionDigits value is out of range`
      minimumFractionDigits: minimumDecimalPlaces <= 20 ? minimumDecimalPlaces : 20,
      // compact notation overrides maximumFractionDigits to 0-1 by default,
      // so we need to explicitly set it to show the desired decimal places
      ...(compact && {
        maximumFractionDigits: minimumDecimalPlaces <= 20 ? minimumDecimalPlaces : 20,
      }),
    }),
  }

  // SILT isn't an ISO currency, which is all Intl's currency style takes
  if (currency === "silt")
    return `${new Intl.NumberFormat(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: Math.max(2, Math.min(minimumDecimalPlaces ?? 2, 20)),
      ...formatOptions,
      style: "decimal",
      currency: undefined,
      currencyDisplay: undefined,
    }).format(amount)} SILT`

  const formatted = new Intl.NumberFormat(undefined, formatOptions).format(amount)

  // Hack to get trailing ISO code instead of leading
  if (currency !== undefined && currencyDisplay === "code") {
    return `${formatted.replace(`${currency.toUpperCase()}`, "").trim()} ${currency.toUpperCase()}`
  }

  return formatted
}
