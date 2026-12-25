import type { FC } from "react"
import { SubnetCharts } from "./components/SubnetCharts"
import { SubnetTransactions } from "./components/SubnetTransactions"
import { TaoDashboardSidebar } from "./components/sidebar/TaoDashboardSidebar"
import { TaoDashboardSwap } from "./swap/TaoDashboardSwap"
import { TaoDashboardSubnetBreadcrumb } from "./TaoDashboardSubnetBreadcrumb"
import { TaoDashboardSubnetPickerModal } from "./TaoDashboardSubnetPickerModal"

export const TaoDashboardSubnetTradingUI: FC<{ netuid: number }> = ({ netuid }) => {
  return (
    <>
      {/* As tall as the chart and the trade form: the lists beside them scroll. In a narrower window
          the right column goes below, then the trades below the form. */}
      <div className="@container/subnet w-full">
        <div className="mb-6">
          <TaoDashboardSubnetBreadcrumb netuid={netuid} />
        </div>
        <div className="flex w-full flex-col gap-6">
          <div className="flex w-full flex-row @max-[1100px]/subnet:flex-col gap-6">
            {/* Left Column - Charts and Trading */}
            <div className="flex min-w-0 grow flex-col gap-6 overflow-hidden">
              {/* Price Chart */}
              <SubnetCharts netuid={netuid} className="w-full shrink-0" />

              {/* Swap and Transactions row */}
              <div className="flex w-full flex-row @max-[700px]/subnet:flex-col gap-6">
                <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg bg-grey-850">
                  <TaoDashboardSwap netuid={netuid} />
                </div>

                {/* Recent Transactions */}
                <div className="relative @max-[700px]/subnet:h-120 min-w-0 @max-[700px]/subnet:flex-none flex-1">
                  <div className="absolute inset-0 overflow-hidden rounded-lg">
                    <SubnetTransactions netuid={netuid} />
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column - Positions and validators */}
            <div className="relative @max-[1100px]/subnet:w-full w-95 shrink-0">
              <div className="@max-[1100px]/subnet:static absolute inset-0 overflow-hidden">
                <TaoDashboardSidebar netuid={netuid} />
              </div>
            </div>
          </div>
        </div>
      </div>
      <TaoDashboardSubnetPickerModal />
    </>
  )
}
