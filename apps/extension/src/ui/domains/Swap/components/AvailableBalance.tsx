import { Tokens } from "@ui/domains/Asset/Tokens"
import { formatAmount } from "@ui/silt/chain/units"
import { useToken } from "@ui/state/chaindata"
import { cn } from "@ui/util/cn"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

export const AvailableBalance: FC<{
  /** grains. Undefined: not read, shown as "–" and never as 0 */
  balance: bigint | undefined
  label?: string
  tokenId?: string | null
  onMaxClick?: () => void
  className?: string
}> = ({ balance, label, tokenId, onMaxClick, className }) => {
  const { t } = useTranslation()
  const token = useToken(tokenId)

  if (!token) return null

  return (
    <div
      className={cn(
        "flex w-full items-center justify-end gap-2 overflow-hidden text-body-secondary text-xs",
        className
      )}
    >
      <div className="text-body-secondary">{label ?? t("Balance:")}</div>
      {balance === undefined ? (
        <div className="text-body-secondary">–</div>
      ) : (
        <Tokens
          amount={formatAmount(balance, 9).replace(/,/g, "")}
          symbol={token.symbol}
          noCountUp
          className="text-body-secondary"
        />
      )}
      {!!onMaxClick && !!balance && (
        <button
          type="button"
          className="rounded-full bg-grey-800 px-3 py-1 enabled:hover:bg-grey-750 enabled:hover:text-body disabled:cursor-not-allowed disabled:opacity-50"
          onClick={onMaxClick}
        >
          {t("Max")}
        </button>
      )}
    </div>
  )
}
