import type { TokenId } from "@talismn/chaindata-provider"
import { cn } from "@ui/util/cn"
import { formatFee } from "@ui/util/formatBalance"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

export const StakingFeeEstimate: FC<{
  isLoading?: boolean
  error?: unknown
  plancks: bigint | null | undefined
  tokenId: TokenId | null | undefined
  className?: string
  tokensClassName?: string
}> = ({ error, isLoading, plancks, tokenId, className, tokensClassName }) => {
  const { t } = useTranslation()
  return (
    <>
      {error ? (
        <div className={cn("truncate text-alert-error", className)}>
          {t("Failed to estimate fee")}
        </div>
      ) : (plancks || plancks === 0n) && tokenId ? (
        <span className={cn("text-body", isLoading && "animate-pulse", className, tokensClassName)}>
          {formatFee(plancks)} SILT
        </span>
      ) : isLoading ? (
        <div
          className={cn("animate-pulse rounded-xs bg-body-disabled text-body-disabled", className)}
        >
          0.000000 SILT
        </div>
      ) : (
        "–"
      )}
    </>
  )
}
