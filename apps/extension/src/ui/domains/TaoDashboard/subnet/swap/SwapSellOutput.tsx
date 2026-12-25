import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import { useSwap } from "@ui/domains/Swap/SwapProvider"
import { useToken } from "@ui/state/chaindata"
import { SwapOutputEstimate } from "./SwapTabShared"

export const SwapSellOutput = () => (
  <div className="flex w-full flex-col gap-5 overflow-hidden">
    <div className="flex w-full flex-col gap-6 overflow-hidden rounded bg-black p-6">
      <div className="flex h-20 w-full items-center justify-between gap-6 overflow-hidden text-sm">
        <div className="grow truncate">
          <SwapOutputEstimate />
        </div>
        <TokenOutDisplay />
      </div>
    </div>
  </div>
)

const TokenOutDisplay = () => {
  const { toTokenId } = useSwap()
  const tokenOut = useToken(toTokenId)

  if (!tokenOut) return null

  return (
    <div className="flex items-center gap-4">
      <TokenLogo className="text-xl" tokenId={tokenOut.id} />
      <div className="flex flex-col items-start gap-1">
        <div className="text-base text-body">{tokenOut.symbol}</div>
        <div className="text-body-secondary text-xs">{tokenOut.name}</div>
      </div>
    </div>
  )
}
