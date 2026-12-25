import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { LostAccountsNotice } from "@ui/domains/Account/EarlierAccountNotice"
import { ImportedEmptyHint } from "@ui/domains/Account/ImportedEmptyHint"
import { PopupAssetsTable } from "@ui/domains/Portfolio/AssetsTable"
import { BalancesLiveNote } from "@ui/domains/Portfolio/BalancesLiveNote"
import { PortfolioTabs } from "@ui/domains/Portfolio/PortfolioTabs"
import { PortfolioToolbarTokens } from "@ui/domains/Portfolio/PortfolioToolbarTokens"
import { usePortfolioNavigation } from "@ui/domains/Portfolio/usePortfolioNavigation"
import { ConnectionMessage } from "@ui/silt/ConnectionMessage"
import { useBalancesReadStatus } from "@ui/state/balances"
import { usePortfolioGlobalData } from "@ui/state/portfolio"
import { type FC, Suspense } from "react"
import { useMatch } from "react-router-dom"

import { PortfolioAssetsHeader } from "./shared/PortfolioAssetsHeader"

const MainContent: FC = () => {
  const { networks } = usePortfolioGlobalData()
  const balancesStatus = useBalancesReadStatus()

  const matchTokens = useMatch("/portfolio/tokens")

  if (!networks.length || balancesStatus === "failed")
    return (
      <ConnectionMessage className="mt-56 flex flex-col items-center justify-center gap-8 text-center text-body-secondary" />
    )

  if (matchTokens) return <PopupAssetsTable />

  return null
}

export const PortfolioAssets = () => {
  const { selectedAccount } = usePortfolioNavigation()
  return (
    <>
      <PortfolioAssetsHeader />
      <BalancesLiveNote className="mt-2" />
      {selectedAccount && (
        <div className="mt-4 flex flex-col gap-4">
          <LostAccountsNotice address={selectedAccount.address} />
          <ImportedEmptyHint />
        </div>
      )}
      <PortfolioTabs className="mt-4" />
      <Suspense fallback={<SuspenseTracker name="PortfolioAssets.TabContent" />}>
        <PortfolioAssetsToolbar />
        <MainContent />
      </Suspense>
    </>
  )
}

const PortfolioAssetsToolbar = () => {
  const matchTokens = useMatch("/portfolio/tokens")

  return <>{!!matchTokens && <PortfolioToolbarTokens />}</>
}
