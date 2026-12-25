import { cn } from "@ui/util/cn"
import type { FC } from "react"
import { SubnetPriceChart } from "./price-chart/SubnetPriceChart"

interface SubnetChartsProps {
  netuid: number
  className?: string
}

export const SubnetCharts: FC<SubnetChartsProps> = ({ netuid, className }) => (
  <div className={cn("h-130 overflow-hidden rounded-lg bg-grey-900", className)}>
    <SubnetPriceChart netuid={netuid} />
  </div>
)
