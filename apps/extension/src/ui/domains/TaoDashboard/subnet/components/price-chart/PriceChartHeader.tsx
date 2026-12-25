import { ArrowDownRightIcon, ArrowUpRightIcon } from "@talismn/icons"
import { EmissionPerDay } from "@ui/domains/TaoDashboard/shared/EmissionPerDay"
import { Skeleton } from "@ui/domains/TaoDashboard/shared/Skeleton"
import { subnetPageUrl } from "@ui/silt/chain/subnetFigures"
import { compactNumber, DASH, percent, priceNumber } from "@ui/silt/format"
import { useNetwork } from "@ui/silt/hooks"
import { cn } from "@ui/util/cn"
import type { FC, PropsWithChildren, ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useSubnetStats } from "./useSubnetStats"

interface PriceChartHeaderProps {
  netuid: number
}

export const PriceChartHeader: FC<PriceChartHeaderProps> = ({ netuid }) => {
  const { t } = useTranslation()
  const {
    data: { tokenPrice, priceChange24h, marketCap, supply, volume24h, emission, symbol },
    isLoading,
    isPriceError,
  } = useSubnetStats(netuid)
  const explorer = useNetwork()?.explorer
  const detailsUrl = explorer ? subnetPageUrl(explorer, netuid) : undefined

  if (isLoading) {
    return <PriceChartHeaderSkeleton />
  }

  return (
    <div className="flex min-h-25.5 flex-wrap content-center items-end justify-between gap-x-12 gap-y-6 @max-[760px]/subnet:px-8 px-12 py-6">
      <div className={cn("shrink-0", isPriceError && "invisible")}>
        <div className="flex items-baseline gap-2">
          <span className="whitespace-nowrap font-bold @max-[760px]/subnet:text-md text-white text-xl">
            {tokenPrice === null
              ? t("Never traded")
              : `1 ${symbol} = ${priceNumber(tokenPrice)} SILT`}
          </span>
        </div>
        <div className="mt-1 flex items-center gap-6">
          {priceChange24h !== null && (
            <span
              className={cn(
                "flex items-center gap-1 rounded-xs px-2 text-sm",
                priceChange24h >= 0 ? "bg-buy/10 text-buy" : "bg-sell/10 text-sell"
              )}
            >
              <span>{percent(Math.abs(priceChange24h) / 100)}</span>
              {priceChange24h > 0 && <ArrowUpRightIcon className="size-6" />}
              {priceChange24h < 0 && <ArrowDownRightIcon className="size-6" />}
            </span>
          )}
          {detailsUrl && (
            <a
              href={detailsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="whitespace-nowrap text-body-secondary text-xs hover:text-body focus-visible:text-body"
              data-testid="subnet-details-link"
            >
              {t("Subnet details")} ↗
            </a>
          )}
        </div>
      </div>

      {/* every figure stays: in a narrow window they scroll sideways */}
      <div className="scroll-x min-w-0 max-w-full" data-testid="subnet-figures">
        <div className="flex w-max items-end @max-[760px]/subnet:gap-8 gap-12 pb-1">
          <Metric label={t("24h volume")}>
            {volume24h === null ? DASH : `${compactNumber(volume24h)} SILT`}
          </Metric>
          <Metric label={t("Market cap")}>
            {marketCap === null ? DASH : `${compactNumber(marketCap)} SILT`}
          </Metric>
          <Metric label={t("Circulating supply")}>{compactNumber(supply)}</Metric>
          <Metric label={t("Issued per day")}>
            <EmissionPerDay emission={emission} />
          </Metric>
        </div>
      </div>
    </div>
  )
}

const PriceChartHeaderSkeleton = () => (
  <div className="flex min-h-25.5 flex-wrap items-center justify-between gap-4 overflow-hidden @max-[760px]/subnet:px-8 px-12 py-6">
    <div className="flex w-full items-end justify-between gap-4">
      <div className="flex flex-col gap-4">
        <div className="flex items-baseline gap-2">
          <Skeleton className="h-14 w-96" />
        </div>
        <div className="mt-1 flex items-center gap-2">
          <Skeleton className="h-12 w-72" />
        </div>
      </div>
      <div className="flex items-center gap-12">
        <MetricSkeleton titleClassName="w-32" valueClassName="w-40" />
        <MetricSkeleton titleClassName="w-36" valueClassName="w-44" />
        <MetricSkeleton titleClassName="w-32" valueClassName="w-36" />
        <MetricSkeleton titleClassName="w-36" valueClassName="w-40" />
      </div>
    </div>
  </div>
)

const MetricSkeleton: FC<{ titleClassName?: string; valueClassName?: string }> = ({
  titleClassName,
  valueClassName,
}) => (
  <div className="flex flex-col items-start justify-between gap-2">
    <Skeleton className={cn("h-8 w-32", titleClassName)} />
    <Skeleton className={cn("h-10 w-40", valueClassName)} />
  </div>
)

const Metric: FC<PropsWithChildren<{ label: ReactNode }>> = ({ label, children }) => {
  return (
    <div className="flex flex-col items-start justify-between gap-2">
      <span className="text-body-secondary text-xs">{label}</span>
      <span className="whitespace-nowrap font-medium @max-[760px]/subnet:text-sm text-md text-white">
        {children}
      </span>
    </div>
  )
}
