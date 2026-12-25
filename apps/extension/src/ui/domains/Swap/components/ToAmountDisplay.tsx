import { BalanceFormatter } from "@talismn/balances"
import { Skeleton } from "@ui/components/Skeleton"
import { Fiat } from "@ui/domains/Asset/Fiat"
import { Tokens } from "@ui/domains/Asset/Tokens"
import { isSilt } from "@ui/silt/tokens"
import { useToken } from "@ui/state/chaindata"
import { useTokenRates } from "@ui/state/tokenRates"
import { useMemo } from "react"
import { useSwap } from "../SwapProvider"

export const ToAmountDisplay = () => {
  const { toAmount, toTokenId, fromAmount, netuid, book, isLimit } = useSwap()
  const toToken = useToken(toTokenId ?? undefined)
  const tokenRates = useTokenRates(toTokenId)

  const formatter = useMemo(() => {
    if (!toToken) return new BalanceFormatter(0n, 18)
    return new BalanceFormatter(toAmount ?? 0n, toToken.decimals, tokenRates)
  }, [toAmount, toToken, tokenRates])

  // Show skeleton placeholder while waiting for the order book
  if (netuid !== undefined && fromAmount && !isLimit && book.isLoading)
    return (
      <div className="flex flex-col items-end">
        <div className="h-12">
          <Skeleton className="w-40 text-md">0</Skeleton>
        </div>
        <Skeleton className="text-xs">$0.00</Skeleton>
      </div>
    )

  if (!toAmount || !toToken || !formatter)
    return (
      <div className="flex flex-col items-end">
        <div className="h-12">
          <div className="text-body-secondary text-md">0</div>
        </div>
        {!isSilt(toTokenId) && (
          <Fiat isEstimate amount={formatter} className="text-body-inactive text-xs" />
        )}
      </div>
    )

  return (
    <div className="flex flex-col items-end">
      <div className="h-12">
        <Tokens amount={formatter.tokens} decimals={toToken.decimals} className="text-md" />
      </div>
      {!isSilt(toTokenId) && (
        <Fiat isEstimate amount={formatter} className="text-body-inactive text-xs" />
      )}
    </div>
  )
}
