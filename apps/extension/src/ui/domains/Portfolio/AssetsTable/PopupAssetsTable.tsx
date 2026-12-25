import type { Balances } from "@talismn/balances"
import { LockIcon } from "@talismn/icons"
import { useVirtualizer } from "@tanstack/react-virtual"
import { Accordion, AccordionIcon } from "@ui/components/Accordion"
import { FadeIn } from "@ui/components/FadeIn"
import { useScrollContainer } from "@ui/components/ScrollContainer"
import { AssetPrice } from "@ui/domains/Asset/AssetPrice"
import { Fiat } from "@ui/domains/Asset/Fiat"
import { TokenDisplaySymbol } from "@ui/domains/Asset/TokenDisplaySymbol"
import { Tokens } from "@ui/domains/Asset/Tokens"
import { useBondButton } from "@ui/domains/Staking/Bond/hooks/useBondButton"
import { StakeUnstakeButtons } from "@ui/domains/Staking/StakeUnstakeButtons"
import { HoldingReturn } from "@ui/domains/Staking/shared/HoldingReturn"
import { useUnbondButton } from "@ui/domains/Staking/Unbond/useUnbondButton"
import { useBalancesStatus } from "@ui/hooks/useBalancesStatus"
import { useNavigateWithQuery } from "@ui/hooks/useNavigateWithQuery"
import { useOpenClose } from "@ui/hooks/useOpenClose"
import { isSilt } from "@ui/silt/tokens"
import { useHoldingReturns } from "@ui/silt/useHoldingReturns"
import { useNetworkById } from "@ui/state/chaindata"
import { usePortfolioGlobalData } from "@ui/state/portfolio"
import { useSelectedCurrency } from "@ui/state/settings"
import { cn } from "@ui/util/cn"
import { type FC, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { TokenLogo } from "../../Asset/TokenLogo"
import { StaleBalancesIcon } from "../StaleBalancesIcon"
import { usePortfolioDisplayBalances } from "../useDisplayBalances"
import { usePortfolioNavigation } from "../usePortfolioNavigation"
import { useTokenBalancesSummary } from "../useTokenBalancesSummary"
import { usePortfolioSymbolBalancesByFilter } from "./usePortfolioSymbolBalances"

const AssetRowSkeleton = ({ className }: { className?: string }) => {
  return (
    <div
      className={cn(
        "mt-4 flex h-28 items-center gap-6 rounded-sm bg-black-secondary px-6",
        className
      )}
    >
      <div className="h-16 w-16 animate-pulse rounded-full bg-grey-700 px-6 text-xl"></div>
      <div className="grow space-y-1">
        <div className="flex justify-between gap-1">
          <div className="h-7 w-20 animate-pulse rounded-xs bg-grey-700"></div>
          <div className="h-7 w-25 animate-pulse rounded-xs bg-grey-700"></div>
        </div>
        <div className="flex justify-between gap-1">
          <div className="h-7 w-10 animate-pulse rounded-xs bg-grey-700"></div>
          <div className="h-7 w-15 animate-pulse rounded-xs bg-grey-700"></div>
        </div>
      </div>
    </div>
  )
}

const AssetRow: FC<{
  balances: Balances
  noCountUp: boolean
  locked?: boolean
}> = ({ balances, locked, noCountUp }) => {
  const { selectedAccount } = usePortfolioNavigation()

  const status = useBalancesStatus(balances)

  const { token, summary } = useTokenBalancesSummary(balances)
  const network = useNetworkById(token?.networkId)

  const navigate = useNavigateWithQuery()
  const handleClick = useCallback(() => {
    if (!token) return

    navigate(`/portfolio/tokens/${encodeURIComponent(token.symbol)}`)
  }, [navigate, token])

  const { tokens, fiat } = useMemo(() => {
    return {
      tokens: locked ? summary.lockedTokens : summary.availableTokens,
      fiat: locked ? summary.lockedFiat : summary.availableFiat,
    }
  }, [
    locked,
    summary.availableFiat,
    summary.availableTokens,
    summary.lockedFiat,
    summary.lockedTokens,
  ])

  const { canBond } = useBondButton({ balances })
  const { canUnbond } = useUnbondButton({ balances })
  const showStakingButton = (canBond || canUnbond) && !locked
  // the locked group shows what the staked part earns a day
  const returns = useHoldingReturns(locked ? balances : null)

  if (!token || !summary || !network) return null

  return (
    <div className={cn("group relative w-full", returns?.total ? "min-h-28" : "h-28")}>
      <button
        type="button"
        className={cn(
          "flex size-full items-center overflow-hidden rounded-sm bg-grey-850 hover:bg-grey-800",
          // what the stake earns a day: a full-width line under the row, the name keeps its room
          returns?.total && "min-h-28 flex-wrap pb-3"
        )}
        onClick={handleClick}
      >
        <div className="shrink-0 p-6 text-xl">
          <TokenLogo tokenId={token.id} />
        </div>
        <div className="relative flex grow items-center gap-4 overflow-hidden pr-6">
          <div className="flex grow flex-col gap-2 overflow-hidden text-left">
            <div className="flex w-full items-center gap-3 overflow-hidden">
              <div className="flex w-full items-center gap-3 overflow-hidden font-bold text-body text-sm">
                <div className="truncate">
                  <TokenDisplaySymbol tokenId={token.id} />
                </div>
              </div>
            </div>

            {isSilt(token.id) ? (
              <div className="text-body-secondary text-xs">{token.name}</div>
            ) : (
              <AssetPrice
                tokenId={token.id}
                balances={balances}
                className="text-body-secondary text-xs"
              />
            )}
          </div>
          <div
            className={cn(
              "flex min-w-40 shrink-0 flex-col items-end gap-2 text-right",
              status.status === "fetching" && "animate-pulse transition-opacity"
            )}
          >
            <div
              className={cn(
                "whitespace-nowrap font-bold text-sm",
                locked ? "text-body-secondary" : "text-white",
                selectedAccount?.type !== "watch-only" && showStakingButton && "group-hover:hidden"
              )}
            >
              {locked ? <LockIcon className="lock mr-2 inline align-baseline text-xs" /> : null}
              <Tokens amount={tokens} symbol={token?.symbol} noCountUp={noCountUp} isBalance />
              <StaleBalancesIcon
                className="alert ml-2 inline align-baseline text-sm"
                staleChains={status.status === "stale" ? status.staleChains : []}
              />
            </div>
            <div
              className={cn(
                "text-body-secondary text-xs leading-base",
                selectedAccount?.type !== "watch-only" && showStakingButton && "group-hover:hidden"
              )}
            >
              {isSilt(token.id) ? (
                returns?.total ? null : (
                  <>&nbsp;</>
                )
              ) : fiat === null ? (
                "–"
              ) : (
                <>
                  ≈ <Fiat amount={fiat} isBalance noCountUp={noCountUp} />
                </>
              )}
            </div>
          </div>
        </div>
        {returns?.total ? (
          <div className="-mt-2 basis-full pr-6 text-right">
            <HoldingReturn value={returns.total} symbol={token.symbol} />
          </div>
        ) : null}
      </button>

      {showStakingButton ? (
        <div className="absolute top-0 right-4 hidden h-28 items-center justify-center group-hover:flex">
          <StakeUnstakeButtons balances={balances} />
        </div>
      ) : null}
    </div>
  )
}

type GroupProps = {
  label: ReactNode
  fiatAmount: number
  className?: string
  children?: ReactNode
}

const BalancesGroup = ({ label, fiatAmount, className, children }: GroupProps) => {
  const { isOpen, toggle } = useOpenClose(true)

  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        className={cn("flex cursor-pointer items-center gap-2 text-sm", className)}
        onClick={toggle}
      >
        <div className="grow text-left text-body-secondary">{label}</div>
        <div className="truncate text-body-secondary">
          <Fiat amount={fiatAmount} isBalance />
        </div>
        <div className="flex flex-col justify-center text-body-secondary text-md">
          <AccordionIcon isOpen={isOpen} />
        </div>
      </button>
      <Accordion alwaysRender isOpen={isOpen}>
        {children}
      </Accordion>
    </div>
  )
}

export const PopupAssetsTable = () => {
  const { t } = useTranslation()
  const { selectedAccount: account } = usePortfolioNavigation()

  const { isInitialising } = usePortfolioGlobalData()
  const balances = usePortfolioDisplayBalances("network")

  // group by status by token (symbol)
  const { availableSymbolBalances: available, lockedSymbolBalances } =
    usePortfolioSymbolBalancesByFilter("search")

  const currency = useSelectedCurrency()

  // calculate totals
  const {
    total,
    transferable: totalAvailable,
    unavailable: totalLocked,
  } = useMemo(() => balances.sum.fiat(currency), [balances.sum, currency])

  if (!available.length && !lockedSymbolBalances.length && !isInitialising)
    return (
      <FadeIn>
        <div className="rounded-sm bg-black-secondary py-10 text-center text-body-secondary text-xs">
          {account ? t("No assets to display for this account.") : t("No assets to display.")}
        </div>
      </FadeIn>
    )

  return (
    <FadeIn>
      <div>
        {!!account && (
          <>
            <div className="flex items-center gap-2 text-md">
              <div className="grow text-left text-body">{t("Total")}</div>
              <div className="truncate text-body-secondary">
                <Fiat amount={total} isBalance />
              </div>
            </div>
            <div className="h-4" />
          </>
        )}
        <BalancesGroup label={t("Available")} fiatAmount={totalAvailable}>
          <VirtualizedRows rows={available} />
          {isInitialising && <AssetRowSkeleton />}
          {!isInitialising && !available.length && (
            <div className="rounded-sm bg-black-secondary py-10 text-center text-body-secondary text-xs">
              {account
                ? t("There are no available balances for this account.")
                : t("There are no available balances.")}
            </div>
          )}
          <div className="h-4" />
        </BalancesGroup>
        {lockedSymbolBalances.length > 0 && (
          <BalancesGroup
            label={
              <div className="flex items-center gap-2">
                <div>{t("Locked")}</div>
                <div>
                  <LockIcon className="text-sm" />
                </div>
              </div>
            }
            fiatAmount={totalLocked}
          >
            <VirtualizedRows
              key="locked"
              rows={lockedSymbolBalances}
              locked
              // workaround bug in the virtualizer: first few rows arent always rendered here
              // there shouldnt be many locked row anyways
              overscan={lockedSymbolBalances.length}
            />
          </BalancesGroup>
        )}
      </div>
    </FadeIn>
  )
}

const VirtualizedRows: FC<{ rows: [string, Balances][]; locked?: boolean; overscan?: number }> = ({
  rows,
  locked,
  overscan,
}) => {
  const [noCountUp, setNoCountUp] = useState(false)
  const { ref: refContainer } = useScrollContainer()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const timeout = setTimeout(() => {
      // we only want count up on the first rendering of the table
      // ex: sorting or filtering rows using search box should not trigger count up
      setNoCountUp(true)
    }, 500)

    return () => clearTimeout(timeout)
  }, [])

  const virtualizer = useVirtualizer({
    count: rows.length,
    overscan: overscan ?? 5,
    gap: 8,
    estimateSize: () => 56,
    getScrollElement: () => refContainer.current,
  })

  return (
    <div ref={ref}>
      <div
        className="relative w-full"
        style={{
          height: `${virtualizer.getTotalSize()}px`,
        }}
      >
        {virtualizer.getVirtualItems().map((item) => (
          <div
            key={item.key}
            // measured: a staked holding's row is taller, with what it earns a day
            ref={virtualizer.measureElement}
            data-index={item.index}
            className="absolute top-0 left-0 w-full"
            style={{
              transform: `translateY(${item.start}px)`,
            }}
          >
            {!!rows[item.index] && (
              <AssetRow balances={rows[item.index][1]} locked={locked} noCountUp={noCountUp} />
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
