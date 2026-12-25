import { bind } from "@react-rxjs/core"
import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  ChevronRightIcon,
  InfoIcon,
  ZapOffIcon,
  ZapPlusIcon,
} from "@talismn/icons"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { Fiat } from "@ui/domains/Asset/Fiat"
import { TokensAndFiat } from "@ui/domains/Asset/TokensAndFiat"
import { useBittensorBondModal } from "@ui/domains/Staking/Bittensor/hooks/useBittensorBondModal"
import { normalizeGreek } from "@ui/domains/Staking/Bittensor/utils/normalizeGreek"
import { compactNumber, DASH, percent, priceNumber } from "@ui/silt/format"
import { Live } from "@ui/silt/LiveNumber"
import { cn } from "@ui/util/cn"
import {
  type FC,
  memo,
  type PropsWithChildren,
  type Ref,
  type UIEventHandler,
  useCallback,
  useMemo,
} from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"
import { BehaviorSubject } from "rxjs"
import { TokenLogo } from "../../Asset/TokenLogo"
import { EmissionPerDay } from "../shared/EmissionPerDay"
import { SubnetTicker } from "../shared/SubnetTicker"
import type { TimePeriod } from "../shared/types"
import { ReactComponent as SortIcon } from "./sort-active.svg"
import {
  type TaoDashboardSubnet,
  type TaoDashboardSubnetsErrors,
  type TaoDashboardSubnetsLoading,
  useTaoDashboardSubnets,
} from "./useTaoDashboardSubnets"

type SortOrder = "asc" | "desc"
type SortSetting = {
  key: keyof TaoDashboardSubnet
  order: SortOrder
}

/** Every column, always: in a narrower window the table scrolls sideways (scroll-x). */
const COLUMNS =
  "grid-cols-[minmax(174px,2fr)_minmax(96px,1fr)_minmax(104px,1.1fr)_minmax(104px,1fr)_minmax(124px,1fr)_minmax(124px,1fr)_minmax(108px,0.9fr)_60px_16px]"
/** the columns' least widths, their gaps and the row's padding */
const MIN_WIDTH = "min-w-[63rem]"

const DEFAULT_SORT_SETTING: SortSetting = { key: "netuid", order: "asc" }

// keep track of sort setting globally so it persists across navigation
const sortSetting$ = new BehaviorSubject<SortSetting>(DEFAULT_SORT_SETTING)
const [useSortSetting] = bind(sortSetting$)

const useSetSortSetting = () =>
  useCallback((updater: SortSetting | ((prev: SortSetting) => SortSetting)) => {
    const next = typeof updater === "function" ? updater(sortSetting$.getValue()) : updater
    sortSetting$.next(next)
  }, [])

/** A row's price text. */
type PriceText = (price: number | undefined) => string

// Mini sparkline chart component
const SparklineChart: FC<{ data: number[]; isPositive: boolean }> = ({ data, isPositive }) => {
  if (data.length <= 1) return null

  const min = Math.min(...data)
  const max = Math.max(...data)
  const range = max - min || 1

  const points = data
    .map((value, index) => {
      const x = (index / (data.length - 1)) * 60
      const y = 18 - ((value - min) / range) * 14
      return `${x},${y}`
    })
    .join(" ")

  return (
    <svg width="60" height="20" className="overflow-visible" aria-hidden="true">
      <polyline
        points={points}
        fill="none"
        stroke={isPositive ? "var(--color-price-up)" : "var(--color-price-down)"}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// Price change indicator
const PriceChange: FC<{ change: number | undefined }> = ({ change }) => {
  if (change === undefined) return null

  const isPositive = change > 0
  const isNegative = change < 0

  return (
    <span
      className={cn(
        "flex items-center gap-1 whitespace-nowrap",
        isPositive && "text-buy",
        isNegative && "text-sell",
        !isPositive && !isNegative && "text-body-secondary"
      )}
    >
      {percent(change / 100, true)}
      {isPositive && <ArrowUpRightIcon />}
      {isNegative && <ArrowDownRightIcon />}
    </span>
  )
}

/** What scrolls sideways: the header kept apart from the table follows the table (and back). */
type ScrollX = { scrollRef?: Ref<HTMLDivElement>; onScroll?: UIEventHandler<HTMLDivElement> }

export const TaoDashboardSubnetsTableHeader: FC<{ period: TimePeriod } & ScrollX> = ({
  period,
  scrollRef,
  onScroll,
}) => {
  const sortSetting = useSortSetting()
  const setSortSetting = useSetSortSetting()

  return (
    <div ref={scrollRef} onScroll={onScroll} className="no-scrollbar overflow-x-auto">
      <div className={MIN_WIDTH}>
        <HeaderRow period={period} sortSetting={sortSetting} setSortSetting={setSortSetting} />
      </div>
    </div>
  )
}

export const TaoDashboardSubnetsTable: FC<
  {
    search?: string
    period: TimePeriod
    hideHeader?: boolean
  } & ScrollX
> = ({ search = "", period, hideHeader = false, scrollRef, onScroll }) => {
  const { subnets, isLoading, isError, loading, errors, isDay } = useTaoDashboardSubnets(period)
  const { t } = useTranslation()
  const sortSetting = useSortSetting()
  const setSortSetting = useSetSortSetting()

  const filteredSubnets = useMemo(() => {
    const trimmedSearch = normalizeGreek(search.trim().toLowerCase())
    if (!trimmedSearch) return subnets

    return subnets.filter((subnet) => {
      return (
        normalizeGreek(subnet.token.subnetName?.toLowerCase() ?? "").includes(trimmedSearch) ||
        normalizeGreek(subnet.token.symbol.toLowerCase()).includes(trimmedSearch) ||
        `sn${subnet.netuid}`.includes(trimmedSearch) ||
        String(subnet.netuid).includes(trimmedSearch)
      )
    })
  }, [search, subnets])

  const sortedSubnets = useMemo(() => {
    return filteredSubnets.concat().sort((a, b) => {
      const valA = a[sortSetting.key] ?? undefined
      const valB = b[sortSetting.key] ?? undefined

      // Push undefined values to the end regardless of sort order
      if (valA === undefined && valB === undefined) return 0
      if (valA === undefined) return 1
      if (valB === undefined) return -1

      switch (typeof valA) {
        case "number":
          return sortSetting.order === "asc" ? valA - (valB as number) : (valB as number) - valA
        case "string":
          return sortSetting.order === "asc"
            ? (valA as string).localeCompare(valB as string)
            : (valB as string).localeCompare(valA as string)
        default:
          return 0
      }
    })
  }, [filteredSubnets, sortSetting])

  // 4 significant digits on every price, as siltapp (Lee, Dec 15): 0.02606, 301.6, 2.296
  const priceText = useMemo<PriceText>(
    () => (price) => (price === undefined ? DASH : priceNumber(price)),
    []
  )

  if (isLoading) {
    return (
      // biome-ignore lint/a11y/useSemanticElements: intentional div-based grid layout with ARIA roles
      <div
        role="table"
        ref={scrollRef}
        onScroll={onScroll}
        className={cn(
          "scroll-x w-full bg-black-secondary",
          hideHeader ? "rounded-b-lg" : "rounded-lg"
        )}
      >
        <div className={MIN_WIDTH}>
          {!hideHeader && (
            <HeaderRow period={period} sortSetting={sortSetting} setSortSetting={setSortSetting} />
          )}
          <div className="flex w-full flex-col gap-px overflow-hidden bg-grey-750">
            {Array.from({ length: 8 }).map((_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static list
              <div key={i} className="h-44 animate-pulse bg-grey-850" />
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: intentional div-based grid layout with ARIA roles
    <div
      role="table"
      ref={scrollRef}
      onScroll={onScroll}
      className={cn(
        "scroll-x w-full bg-black-secondary",
        hideHeader ? "rounded-b-lg" : "rounded-lg"
      )}
    >
      <div className={MIN_WIDTH}>
        {!hideHeader && (
          <HeaderRow period={period} sortSetting={sortSetting} setSortSetting={setSortSetting} />
        )}
        <div className="flex w-full flex-col gap-px overflow-hidden bg-grey-750">
          {sortedSubnets.map((subnet) => (
            <SubnetRow
              key={subnet.netuid}
              priceText={priceText}
              subnet={subnet}
              loading={loading}
              errors={errors}
              isDay={isDay}
            />
          ))}
          {isError && (
            <div className="bg-grey-900 p-12 text-center text-alert-warn">
              {t("The subnets couldn't be read. Trying again.")}
            </div>
          )}
          {!isError && !sortedSubnets.length && (
            <div className="bg-grey-900 p-12 text-center text-body-secondary">
              {subnets.length ? t("No subnet matches your search") : t("There are no subnets yet")}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

const SortIndicator: FC<{ order?: SortOrder }> = ({ order }) => {
  return (
    <SortIcon
      className={cn(
        "size-8 shrink-0",
        order === "asc" && "rotate-180 text-primary",
        order === "desc" && "text-primary"
      )}
    />
  )
}

const HeaderCell: FC<
  PropsWithChildren<{
    sortOrder?: SortOrder
    onSortOrderToggle?: () => void
    className?: string
    showInfoIcon?: boolean
  }>
> = ({ children, sortOrder, onSortOrderToggle, className, showInfoIcon }) => {
  return (
    // biome-ignore lint/a11y/useSemanticElements: intentional div-based grid layout with ARIA roles
    <button
      type="button"
      role="columnheader"
      aria-sort={sortOrder === "asc" ? "ascending" : sortOrder === "desc" ? "descending" : "none"}
      className={cn(
        "flex items-center justify-start gap-1 text-left text-body-secondary text-xs",
        onSortOrderToggle ? "cursor-pointer" : "cursor-default",
        className
      )}
      onClick={onSortOrderToggle}
    >
      <span className="whitespace-nowrap">{children}</span>
      {showInfoIcon && <InfoIcon className="size-6 shrink-0 text-body-disabled" />}
      {!!onSortOrderToggle && <SortIndicator order={sortOrder} />}
    </button>
  )
}

const HeaderRow: FC<{
  period: TimePeriod
  sortSetting: SortSetting
  setSortSetting: (updater: SortSetting | ((prev: SortSetting) => SortSetting)) => void
}> = ({ period, sortSetting, setSortSetting }) => {
  const { t } = useTranslation()

  const handleSortToggle = useCallback(
    (key: keyof TaoDashboardSubnet, first: SortOrder) => () => {
      setSortSetting((current) => {
        if (current.key !== key) return { key, order: first }

        return current.order === first
          ? { key, order: first === "asc" ? "desc" : "asc" }
          : DEFAULT_SORT_SETTING
      })
    },
    [setSortSetting]
  )

  const getSortOrder = useCallback(
    (key: keyof TaoDashboardSubnet): SortOrder | undefined => {
      if (sortSetting.key !== key) return undefined
      return sortSetting.order
    },
    [sortSetting]
  )

  return (
    // biome-ignore lint/a11y/useSemanticElements: intentional div-based grid layout with ARIA roles
    // biome-ignore lint/a11y/useFocusableInteractive: child buttons are focusable
    <div
      role="row"
      className={cn(
        "grid h-20 w-full items-center justify-items-start gap-4 bg-grey-850 px-8 text-body-inactive",
        COLUMNS
      )}
    >
      <HeaderCell
        sortOrder={getSortOrder("netuid")}
        onSortOrderToggle={handleSortToggle("netuid", "asc")}
      >
        {t("Subnet")}
      </HeaderCell>
      <HeaderCell
        sortOrder={getSortOrder("priceChange")}
        onSortOrderToggle={handleSortToggle("priceChange", "desc")}
      >
        {t("Price (SILT)")}
      </HeaderCell>
      <HeaderCell
        sortOrder={getSortOrder("balanceSilt")}
        onSortOrderToggle={handleSortToggle("balanceSilt", "desc")}
      >
        {t("Balance")}
      </HeaderCell>
      <HeaderCell
        sortOrder={getSortOrder("stakedSilt")}
        onSortOrderToggle={handleSortToggle("stakedSilt", "desc")}
      >
        {t("Staked")}
      </HeaderCell>
      <HeaderCell
        sortOrder={getSortOrder("volume")}
        onSortOrderToggle={handleSortToggle("volume", "desc")}
      >
        {t("Volume {{period}} (SILT)", { period: period.toUpperCase() })}
      </HeaderCell>
      <HeaderCell
        sortOrder={getSortOrder("mcap")}
        onSortOrderToggle={handleSortToggle("mcap", "desc")}
      >
        {t("Market cap (SILT)")}
      </HeaderCell>
      <HeaderCell
        sortOrder={getSortOrder("emissionSort")}
        onSortOrderToggle={handleSortToggle("emissionSort", "desc")}
      >
        {t("Issued per day")}
      </HeaderCell>
      <HeaderCell>{t("7d price")}</HeaderCell>
      <HeaderCell>{/* Chevron column */}</HeaderCell>
    </div>
  )
}

const DataCell: FC<PropsWithChildren<{ error?: boolean; className?: string }>> = ({
  children,
  className,
  error,
}) => {
  return (
    // biome-ignore lint/a11y/useSemanticElements: intentional div-based grid layout with ARIA roles
    <div
      role="cell"
      className={cn(
        "flex flex-col items-start justify-center gap-1 whitespace-nowrap text-left",
        className
      )}
    >
      {error === true ? <span className="text-body-inactive">–</span> : children}
    </div>
  )
}

const SkeletonBar: FC<{ className?: string }> = ({ className }) => {
  return <div className={cn("h-4 animate-pulse rounded-xs bg-grey-700", className)} />
}

const SubnetRow: FC<{
  subnet: TaoDashboardSubnet
  loading: TaoDashboardSubnetsLoading
  errors: TaoDashboardSubnetsErrors
  isDay: boolean
  priceText: PriceText
}> = memo(({ subnet, loading, errors, isDay, priceText }) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { open: openBondModal } = useBittensorBondModal()
  const { stakeAddress } = subnet
  const canStake = !!stakeAddress
  const canUnstake = !!subnet.unstakeAddress

  // Compare last price to first price in 7d data to determine chart color
  const firstPrice = !subnet.chartData ? 0 : (subnet.chartData[0] ?? 0)
  const lastPrice = !subnet.chartData ? 0 : (subnet.chartData[subnet.chartData.length - 1] ?? 0)
  const isChartPositive = lastPrice > firstPrice

  const handleRowClick = useCallback(() => {
    navigate(`/bittensor/subnets/${subnet.token.netuid}`)
  }, [navigate, subnet.token.netuid])

  const handleStakeClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      if (!canStake) return
      openBondModal({
        stakeDirection: "bond",
        networkId: subnet.token.networkId,
        netuid: subnet.netuid,
        address: stakeAddress,
      })
    },
    [openBondModal, subnet.token.networkId, subnet.netuid, stakeAddress, canStake]
  )

  const handleUnstakeClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      if (!canUnstake) return
      openBondModal({
        stakeDirection: "unbond",
        networkId: subnet.token.networkId,
        netuid: subnet.netuid,
        address: subnet.unstakeAddress,
      })
    },
    [openBondModal, subnet.token.networkId, subnet.netuid, subnet.unstakeAddress, canUnstake]
  )

  return (
    // biome-ignore lint/a11y/useSemanticElements: intentional div-based grid layout with ARIA roles
    <div
      role="row"
      tabIndex={0}
      aria-label={t("View subnet {{name}}", {
        name: subnet.token.subnetName || `SN${subnet.token.netuid}`,
      })}
      onClick={handleRowClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          handleRowClick()
        }
      }}
      className={cn(
        "group grid h-32 w-full items-center justify-items-start gap-4 bg-grey-900 px-8 text-left text-sm transition-colors",
        "cursor-pointer hover:bg-grey-800",
        COLUMNS
      )}
    >
      {/* Subnet */}
      <DataCell className="w-full flex-row items-center gap-4 overflow-hidden">
        <TokenLogo tokenId={subnet.token.id} className="size-16 shrink-0" />
        <div className="flex grow flex-col gap-1 overflow-hidden">
          <span className="truncate font-semibold text-white">
            {subnet.token.subnetName || t("Subnet {{netuid}}", { netuid: subnet.token.netuid })}
          </span>
          <span className="flex gap-2 text-body-secondary text-xs">
            <SubnetTicker token={subnet.token} />
            SN{subnet.token.netuid}
          </span>
        </div>
      </DataCell>

      {/* Price */}
      <DataCell error={errors.price}>
        {loading.price ? (
          <>
            <SkeletonBar className="h-8 w-32" />
            <SkeletonBar className="h-6 w-40" />
          </>
        ) : (
          <>
            <div className="font-medium text-white">
              <Live>{priceText(subnet.price)}</Live>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <PriceChange change={subnet.priceChange} />
            </div>
          </>
        )}
      </DataCell>

      {/* My Balance */}
      <DataCell error={errors.balance}>
        {loading.balance ? (
          <>
            <SkeletonBar className="h-8 w-24" />
            <SkeletonBar className="h-6 w-20" />
          </>
        ) : (
          <>
            <div>
              <TokensAndFiat tokenId={subnet.token.id} planck={subnet.balance} noFiat isBalance />
            </div>
            <Fiat
              isEstimate
              amount={subnet.balanceSilt ?? undefined}
              forceCurrency="silt"
              className="text-body-secondary text-xs"
              isBalance
            />
          </>
        )}
      </DataCell>

      {/* Staked */}
      <DataCell error={errors.staked}>
        {loading.staked ? (
          <>
            <SkeletonBar className="h-8 w-24" />
            <SkeletonBar className="h-6 w-20" />
          </>
        ) : (
          <>
            <div className="text-white">
              <Live>
                {subnet.stakedSilt !== undefined
                  ? `${compactNumber(subnet.stakedSilt)} SILT`
                  : DASH}
              </Live>
            </div>
            <div className="text-body-secondary text-xs">
              <Live>{`${compactNumber(subnet.stakedAlpha)} ${subnet.token.symbol}`}</Live>
            </div>
          </>
        )}
      </DataCell>

      {/* Volume */}
      <DataCell error={errors.market || (!isDay && subnet.isHistoryError)}>
        {loading.market || (!isDay && subnet.isHistoryLoading) ? (
          <SkeletonBar className="h-8 w-20" />
        ) : (
          <span className="text-white">
            <Live>{compactNumber(subnet.volume)}</Live>
          </span>
        )}
      </DataCell>

      {/* MCap */}
      <DataCell error={errors.mcap}>
        {loading.mcap ? (
          <SkeletonBar className="h-8 w-28" />
        ) : (
          <span className="text-white">
            <Live>{compactNumber(subnet.mcap)}</Live>
          </span>
        )}
      </DataCell>

      {/* Emissions */}
      <DataCell error={errors.emission}>
        {loading.emission ? (
          <SkeletonBar className="h-8 w-20" />
        ) : (
          <span className={subnet.emission ? "text-white" : "text-body-inactive"}>
            <EmissionPerDay emission={subnet.emission} />
          </span>
        )}
      </DataCell>

      {/* Chart / Stake+Unstake on hover */}
      <DataCell>
        <div className="group-hover:hidden">
          {!!subnet.chartData && (
            <SparklineChart data={subnet.chartData} isPositive={isChartPositive} />
          )}
        </div>
        <div className="hidden items-center justify-center gap-2 group-hover:flex">
          <button
            type="button"
            aria-label={t("Stake")}
            disabled={!canStake}
            onClick={handleStakeClick}
            className={cn(
              "inline-flex size-14 items-center justify-center rounded-full",
              canStake
                ? "bg-grey-800 text-body-secondary hover:bg-primary/10 hover:text-primary"
                : "cursor-not-allowed bg-grey-800/50 text-body-disabled"
            )}
          >
            <ZapPlusIcon className="size-8" />
          </button>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <button
                  type="button"
                  aria-label={t("Unstake")}
                  disabled={!canUnstake}
                  onClick={handleUnstakeClick}
                  className={cn(
                    "inline-flex size-14 items-center justify-center rounded-full",
                    canUnstake
                      ? "bg-grey-800 text-body-secondary hover:bg-primary/10 hover:text-primary"
                      : "cursor-default bg-grey-800/50 text-body-disabled"
                  )}
                >
                  <ZapOffIcon className="size-8" />
                </button>
              </span>
            </TooltipTrigger>
            {!canUnstake && <TooltipContent>{t("No subnet balance")}</TooltipContent>}
          </Tooltip>
        </div>
      </DataCell>

      <DataCell>
        <ChevronRightIcon className="size-8 opacity-60" />
      </DataCell>
    </div>
  )
})
