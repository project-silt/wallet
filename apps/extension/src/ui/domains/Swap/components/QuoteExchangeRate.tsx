import { Live } from "@ui/silt/LiveNumber"
import { isSilt } from "@ui/silt/tokens"
import { useToken } from "@ui/state/chaindata"
import { useCallback, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { useSwap } from "../SwapProvider"
import { formatSwapExchangeRate } from "../swap-utils"

export const QuoteExchangeRate = () => {
  const { t } = useTranslation()
  const { fromTokenId, toTokenId, check } = useSwap()
  const { now } = check

  const fromToken = useToken(fromTokenId ?? undefined)
  const toToken = useToken(toTokenId ?? undefined)

  // as everywhere else, "1 ORCA = 2.109 SILT" first; a click turns it around
  const [isTurned, setIsTurned] = useState(false)
  const toggleReversed = useCallback(() => setIsTurned((r) => !r), [])
  const reversed = isSilt(fromTokenId) !== isTurned

  const exchangeRate = useMemo(() => {
    if (!now || !fromToken || !toToken) return undefined
    return formatSwapExchangeRate({
      // what fills, not what was typed: the rest stays in the account
      fromAmount: now.used,
      fromDecimals: fromToken.decimals,
      fromSymbol: fromToken.symbol,
      toDecimals: toToken.decimals,
      toSymbol: toToken.symbol,
      outputAmountBN: now.gets,
      reversed,
    })
  }, [now, fromToken, toToken, reversed])

  return (
    <div className="flex h-11 items-center justify-between gap-8">
      <div className="text-body-secondary text-xs">{t("Average price")}</div>
      <div className="text-body-secondary text-xs">
        {exchangeRate !== undefined ? (
          <button
            type="button"
            className="flex cursor-pointer items-center gap-1 text-body-secondary hover:text-body"
            onClick={toggleReversed}
          >
            <Live>{exchangeRate}</Live>
          </button>
        ) : (
          "–"
        )}
      </div>
    </div>
  )
}
