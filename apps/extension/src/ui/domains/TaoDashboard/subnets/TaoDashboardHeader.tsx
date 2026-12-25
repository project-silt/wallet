import { type Balance, Balances } from "@talismn/balances"
import { subNativeTokenId } from "@talismn/chaindata-provider"
import { TokensAndFiat } from "@ui/domains/Asset/TokensAndFiat"
import { usePortfolioNavigation } from "@ui/domains/Portfolio/usePortfolioNavigation"
import { useCombinedSubnetData } from "@ui/domains/Staking/hooks/bittensor/dTao/useCombinedSubnetData"
import { useBalances, useBalancesReadStatus, useIsBalanceInitializing } from "@ui/state/balances"
import { useToken } from "@ui/state/chaindata"
import { cn } from "@ui/util/cn"
import { type FC, type ReactNode, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { Skeleton } from "../shared/Skeleton"
import { formatCompactNumber } from "../shared/util"
import { BITTENSOR_NETWORK_ID } from "./constants"

export const TaoDashboardHeader = () => {
  const { t } = useTranslation()

  const tao = useToken(subNativeTokenId(BITTENSOR_NETWORK_ID))
  const allBalances = useBalances("all-except-contacts")
  const { selectedAccounts } = usePortfolioNavigation()

  const selectedBalances = useMemo(() => {
    const selectedAccountIds = new Set(selectedAccounts.map((a) => a.address))
    return allBalances.find((b) => selectedAccountIds.has(b.address))
  }, [allBalances, selectedAccounts])

  const { subnetData, isMarketLoading, isMarketError } = useCombinedSubnetData(BITTENSOR_NETWORK_ID)
  const readStatus = useBalancesReadStatus()

  const taoBalances = useMemo(() => {
    if (!tao) return new Balances([])
    return selectedBalances.find({ tokenId: tao.id })
  }, [selectedBalances, tao])

  // Pre-filter to only dTAO balances on Bittensor so that totalStakedPlanck
  // does not recalculate when unrelated balances change.
  const dtaoBalances = useMemo(
    () =>
      selectedBalances.find(
        (b) => b.token?.type === "substrate-dtao" && b.token.networkId === BITTENSOR_NETWORK_ID
      ),
    [selectedBalances]
  )

  const isInitializing = useIsBalanceInitializing()

  const hasCachedBalances = useMemo(
    () => taoBalances.each.some((b) => b.status === "cache"),
    [taoBalances]
  )
  const isBalanceRefetching = hasCachedBalances && !isInitializing

  const volume = useMemo(
    () => subnetData.reduce((sum, s) => sum + (s.volume24h ?? 0n), 0n),
    [subnetData]
  )

  // Alpha at its last traded price, in SILT. Alpha of a subnet that never traded has no price.
  const [totalStakedPlanck, totalAlphaPlanck] = useMemo(() => {
    const sum = (value: (b: Balance) => number | null) =>
      BigInt(Math.round(dtaoBalances.each.reduce((sum, b) => sum + (value(b) ?? 0), 0) * 1e9))
    return [sum((b) => b.reserved.fiat("silt")), sum((b) => b.total.fiat("silt"))]
  }, [dtaoBalances])

  // Total SILT portfolio: native SILT (free + reserved) + alpha tokens converted to SILT
  const totalPortfolioPlanck = useMemo(
    () => taoBalances.sum.planck.total + totalAlphaPlanck,
    [taoBalances, totalAlphaPlanck]
  )

  const isBalanceError = !isInitializing && readStatus !== "live"

  return (
    <div className="@container/subnets w-full">
      <div className="flex h-64 items-center rounded-[12px] border border-grey-800 px-8 py-4">
        <div className="flex shrink-0 items-center gap-12">
          <BalanceStat
            label={t("Total balance")}
            tokenId={tao?.id}
            planck={totalPortfolioPlanck}
            isLoading={isInitializing}
            isError={isBalanceError}
            isRefetching={isBalanceRefetching}
          />
          <BalanceStat
            label={t("Staked subnet tokens")}
            tokenId={tao?.id}
            planck={totalStakedPlanck}
            isLoading={isInitializing}
            isError={isBalanceError}
            isRefetching={isBalanceRefetching}
          />
        </div>

        <div className="flex @max-[675px]/subnets:hidden flex-1 items-center justify-end">
          <div className="flex items-start border-grey-800 border-l py-3 pl-16">
            <MarketStat
              label={t("24h volume, all subnets")}
              value={
                isMarketError
                  ? "–"
                  : isMarketLoading
                    ? null
                    : `${formatCompactNumber(Number(volume) / 1e9)} SILT`
              }
              isLoading={isMarketLoading}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

/** Large balance stat (32px value) for the left section */
const BalanceStat: FC<{
  label: string
  tokenId: string | undefined
  planck: bigint
  isLoading: boolean
  isError: boolean
  isRefetching?: boolean
  className?: string
}> = ({ label, tokenId, planck, isLoading, isError, isRefetching, className }) => {
  const { t } = useTranslation()

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <span className="text-body-secondary text-xs">{label}</span>
      <div>
        {isLoading ? (
          <Skeleton className="h-9.5 w-48" />
        ) : isError ? (
          <span className="font-semibold text-alert-warn text-md leading-base">
            {t("Couldn't be read")}
          </span>
        ) : (
          <span
            className={cn(
              "whitespace-nowrap font-semibold text-body text-xl leading-base",
              isRefetching && "animate-pulse"
            )}
          >
            <TokensAndFiat tokenId={tokenId} planck={planck} noFiat isBalance />
          </span>
        )}
      </div>
    </div>
  )
}

/** Market stat (24px value) for the right section */
const MarketStat: FC<{
  label: ReactNode
  value: ReactNode
  isLoading?: boolean
}> = ({ label, value, isLoading }) => (
  <div className="flex flex-col gap-2">
    <span className="text-body-secondary text-xs">{label}</span>
    {isLoading && !value ? (
      <Skeleton className="h-7.25 w-32" />
    ) : (
      <span className="whitespace-nowrap font-semibold text-body text-xl leading-base">
        {value}
      </span>
    )}
  </div>
)
