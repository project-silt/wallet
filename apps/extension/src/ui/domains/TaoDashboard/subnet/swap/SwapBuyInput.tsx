import type { TokenId } from "@talismn/chaindata-provider"
import { TokenDisplaySymbol } from "@ui/domains/Asset/TokenDisplaySymbol"
import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import { useAmountInput } from "@ui/domains/Swap/components/InputFromAmount"
import { useSwap } from "@ui/domains/Swap/SwapProvider"
import { cn } from "@ui/util/cn"
import type { FC } from "react"
import { useTranslation } from "react-i18next"
import { SelectSenderAccountPill } from "./SelectSenderAccountPill"
import { SwapAmountError, SwapAmountInput, SwapBalance, SwapMaxButton } from "./SwapTabShared"

export const SwapBuyInput: FC = () => {
  const { fromAddress, fromTokenId, setFromAddress, available } = useSwap()
  const { errorMessage } = useAmountInput()

  if (!fromTokenId) return null

  return (
    <div
      className={cn(
        "flex w-full flex-col gap-6 overflow-hidden rounded bg-black p-6",
        "border border-transparent",
        errorMessage && "border-alert-error/50!"
      )}
    >
      <div className="flex w-full items-center justify-between gap-6">
        <SelectSenderAccountPill
          address={fromAddress}
          tokenId={fromTokenId}
          onSelect={setFromAddress}
        />
        {fromAddress && (
          <div className="flex items-center gap-2">
            <SwapBalance amount={available} tokenId={fromTokenId} />
            <SwapMaxButton />
          </div>
        )}
      </div>
      <div className="max-w-full overflow-hidden">
        <div className="flex h-20 w-full gap-6 overflow-hidden">
          <SwapAmountInput />
          <TokenDisplay tokenId={fromTokenId} />
        </div>
        <SwapAmountError />
      </div>
    </div>
  )
}

const TokenDisplay: FC<{ tokenId: TokenId }> = ({ tokenId }) => {
  const { t } = useTranslation()

  return (
    <div className="flex items-center gap-4">
      <TokenLogo className="text-xl" tokenId={tokenId} />
      <div>
        <TokenDisplaySymbol tokenId={tokenId} />
        <div className="text-body-secondary text-xs">{t("Silt network")}</div>
      </div>
    </div>
  )
}
