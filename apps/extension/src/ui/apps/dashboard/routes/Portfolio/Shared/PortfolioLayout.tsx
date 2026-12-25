import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { LostAccountsNotice } from "@ui/domains/Account/EarlierAccountNotice"
import { ImportedEmptyHint } from "@ui/domains/Account/ImportedEmptyHint"
import { BalancesLiveNote } from "@ui/domains/Portfolio/BalancesLiveNote"
import { DashboardPortfolioHeader } from "@ui/domains/Portfolio/DashboardPortfolioHeader"
import { GetStarted } from "@ui/domains/Portfolio/GetStarted/GetStarted"
import { PinNotice } from "@ui/domains/Portfolio/PinNotice"
import { PortfolioTabs } from "@ui/domains/Portfolio/PortfolioTabs"
import { usePortfolioNavigation } from "@ui/domains/Portfolio/usePortfolioNavigation"
import { MainnetNotice } from "@ui/domains/Silt/MainnetNotice"
import { ConnectionMessage } from "@ui/silt/ConnectionMessage"
import { useBalancesReadStatus } from "@ui/state/balances"
import { usePortfolioGlobalData } from "@ui/state/portfolio"
import { type FC, type PropsWithChildren, type ReactNode, Suspense } from "react"

const PortfolioAccountCheck: FC<PropsWithChildren> = ({ children }) => {
  const { networks } = usePortfolioGlobalData()
  const balancesStatus = useBalancesReadStatus()
  const { selectedAccounts } = usePortfolioNavigation()

  if (!selectedAccounts.length) return <GetStarted />

  if (!networks.length || balancesStatus === "failed")
    return (
      <ConnectionMessage className="mt-72 flex flex-col items-center justify-center gap-8 text-center text-body-secondary" />
    )

  return <>{children}</>
}

export const PortfolioLayout: FC<
  PropsWithChildren & { toolbar?: ReactNode; header?: ReactNode }
> = ({ header, toolbar, children }) => {
  return (
    // "-mx-4 px-4" allows for portfolio staking badges to overflow, while keeping a consistant width limit and keep content centered
    <div className="-mx-4 w-full px-4">
      <div className="relative flex w-full flex-col gap-6">
        <Suspense
          fallback={<SuspenseTracker name="DashboardPortfolioLayout.PortfolioAccountCheck" />}
        >
          {header ?? <DashboardPortfolioHeader />}
          <BalancesLiveNote className="-mt-4" />
          <MainnetNotice />
          <LostAccountsNotice />
          <ImportedEmptyHint />
          <PinNotice />
          <PortfolioAccountCheck>
            <div className="flex h-16 w-full items-center justify-between gap-8 overflow-hidden">
              <PortfolioTabs className="my-0 h-14 w-auto font-bold text-md" />
              <div className="shrink-0">
                <Suspense fallback={<SuspenseTracker name="DashboardPortfolioLayout.Toolbar" />}>
                  {toolbar}
                </Suspense>
              </div>
            </div>
            <Suspense fallback={<SuspenseTracker name="DashboardPortfolioLayout.TabContent" />}>
              {children}
            </Suspense>
          </PortfolioAccountCheck>
        </Suspense>
      </div>
    </div>
  )
}
