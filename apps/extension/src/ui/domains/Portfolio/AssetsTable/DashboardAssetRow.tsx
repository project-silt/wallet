import type { Balances } from "@talismn/balances"
import { AssetPrice } from "@ui/domains/Asset/AssetPrice"
import { TokenDisplaySymbol } from "@ui/domains/Asset/TokenDisplaySymbol"
import { useBondButton } from "@ui/domains/Staking/Bond/hooks/useBondButton"
import { StakeUnstakeButtons } from "@ui/domains/Staking/StakeUnstakeButtons"
import { HoldingReturn } from "@ui/domains/Staking/shared/HoldingReturn"
import { useUnbondButton } from "@ui/domains/Staking/Unbond/useUnbondButton"
import { useBalancesStatus } from "@ui/hooks/useBalancesStatus"
import { useNavigateWithQuery } from "@ui/hooks/useNavigateWithQuery"
import { isSilt } from "@ui/silt/tokens"
import { useHoldingReturns } from "@ui/silt/useHoldingReturns"
import { useNetworkById } from "@ui/state/chaindata"
import { cn } from "@ui/util/cn"
import { sharedDecimals } from "@ui/util/formatBalance"
import { type FC, useCallback } from "react"
import { useTranslation } from "react-i18next"
import { TokenLogo } from "../../Asset/TokenLogo"
import { AssetBalanceCellValue } from "../AssetBalanceCellValue"
import { useTokenBalancesSummary } from "../useTokenBalancesSummary"

export const AssetRow: FC<{ balances: Balances; noCountUp?: boolean }> = ({
  balances,
  noCountUp,
}) => {
  const { t } = useTranslation()

  const status = useBalancesStatus(balances)
  const { token, rate, summary } = useTokenBalancesSummary(balances)
  const network = useNetworkById(token?.networkId)

  const navigate = useNavigateWithQuery()
  const handleClick = useCallback(() => {
    if (!token) return
    navigate(`/portfolio/tokens/${encodeURIComponent(token.symbol)}`)
  }, [navigate, token])

  const { canBond } = useBondButton({ balances })
  const { canUnbond } = useUnbondButton({ balances })
  const showStakeButtons = canBond || canUnbond
  const returns = useHoldingReturns(balances)

  if (!token || !network || !summary) return null

  const fixed = sharedDecimals([summary.lockedTokens, summary.availableTokens])

  return (
    <div className={cn("group relative w-full", returns?.total ? "min-h-16.5" : "h-16.5")}>
      <button
        type="button"
        className={cn(
          "grid min-h-16.5 w-full grid-cols-[40%_30%_30%] overflow-hidden rounded bg-grey-850 text-left text-base text-body-secondary hover:bg-grey-800"
        )}
        onClick={handleClick}
      >
        <div className="flex h-full">
          <div className="shrink-0 p-8 text-xl max-[1000px]:pr-4! max-[700px]:pr-3! max-[1000px]:pl-4! max-[700px]:pl-2!">
            <TokenLogo tokenId={token.id} />
          </div>
          <div className="flex min-w-0 grow flex-col justify-center gap-2">
            <div className="flex items-center gap-3">
              <div className="flex min-w-0 items-center gap-4 font-bold text-base text-body">
                {/* a subnet's owner chooses its name, so it can be long */}
                <span className="truncate">
                  <TokenDisplaySymbol tokenId={token.id} />
                </span>
              </div>
            </div>
            {/* SILT has no price of its own here: its name keeps the row as high as the others */}
            {isSilt(token.id) ? (
              <div>{token.name}</div>
            ) : rate ? (
              <AssetPrice
                tokenId={token.id}
                className="max-w-full truncate text-body-secondary max-[1000px]:text-xs"
                balances={balances}
              />
            ) : (
              <div>{t("Never traded")}</div>
            )}
          </div>
        </div>
        <div className="min-h-16.5 text-right">
          <AssetBalanceCellValue
            locked
            render={summary.lockedTokens.gt(0)}
            tokens={summary.lockedTokens}
            fiat={summary.lockedFiat}
            symbol={token.symbol}
            balancesStatus={status}
            className={cn(status.status === "fetching" && "animate-pulse transition-opacity")}
            noCountUp={noCountUp}
            fixed={fixed}
            extra={
              returns?.total ? (
                <HoldingReturn value={returns.total} symbol={token.symbol} />
              ) : undefined
            }
          />
        </div>
        <div className="flex h-16.5 flex-col items-end justify-center gap-2 text-right">
          <AssetBalanceCellValue
            render
            tokens={summary.availableTokens}
            fiat={summary.availableFiat}
            symbol={token.symbol}
            balancesStatus={status}
            className={cn(
              showStakeButtons && "group-hover:hidden",
              status.status === "fetching" && "animate-pulse transition-opacity"
            )}
            noCountUp={noCountUp}
            fixed={fixed}
          />
        </div>
      </button>
      {showStakeButtons ? (
        <div className="absolute top-0 right-8 hidden h-16.5 items-center justify-center group-hover:flex">
          <StakeUnstakeButtons balances={balances} />
        </div>
      ) : null}
    </div>
  )
}
