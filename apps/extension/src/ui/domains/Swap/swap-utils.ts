import { planckToTokens } from "@talismn/util"
import { formatPrice } from "@ui/silt/chain/units"

/**
 * Format a swap exchange rate as "1 fromSymbol = X toSymbol".
 * When `reversed` is true, displays as "1 toSymbol = X fromSymbol".
 * Returns undefined when the rate cannot be computed (e.g. zero output).
 */
export function formatSwapExchangeRate(params: {
  fromAmount: bigint
  fromDecimals: number
  fromSymbol: string
  toDecimals: number
  toSymbol: string
  outputAmountBN: bigint
  reversed?: boolean
}): string | undefined {
  const { fromAmount, fromDecimals, fromSymbol, toDecimals, toSymbol, outputAmountBN, reversed } =
    params
  const toNum = Number(planckToTokens(outputAmountBN.toString(), toDecimals) ?? "0")
  const fromNum = Number(planckToTokens(fromAmount.toString(), fromDecimals) ?? "1")
  if (!toNum || !fromNum) return undefined

  const [baseSymbol, quoteSymbol, rate] = reversed
    ? [toSymbol, fromSymbol, fromNum / toNum]
    : [fromSymbol, toSymbol, toNum / fromNum]

  return `1 ${baseSymbol} = ${formatPrice({ n: rate * 1e12, d: 1e12 })} ${quoteSymbol}`
}
