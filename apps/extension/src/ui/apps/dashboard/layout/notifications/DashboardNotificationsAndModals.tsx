import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { AccountExportModal } from "@ui/domains/Account/AccountExportModal"
import { AccountRemoveModal } from "@ui/domains/Account/AccountRemoveModal"
import { AccountRenameModal } from "@ui/domains/Account/AccountRenameModal"
import { DeleteFolderModal } from "@ui/domains/Account/DeleteFolderModal"
import { RenameFolderModal } from "@ui/domains/Account/RenameFolderModal"
import { CopyAddressModal } from "@ui/domains/CopyAddress"
import { GetStartedModals } from "@ui/domains/Portfolio/GetStarted/GetStartedModals"
import { BittensorBondModal } from "@ui/domains/Staking/Bittensor/BittensorBondModal"
import { BondModal } from "@ui/domains/Staking/Bond/BondModal"
import { PayoutModal } from "@ui/domains/Staking/Payout/PayoutModal"
import { UnbondModal } from "@ui/domains/Staking/Unbond/UnbondModal"
import { SwapModal } from "@ui/domains/Swap/components/SwapModal"
import { RegisterSubnetModal } from "@ui/domains/TaoDashboard/register/RegisterSubnetModal"
import { ExplorerNetworkPickerModal } from "@ui/domains/ViewOnExplorer"
import { Suspense, useEffect, useState } from "react"

import DashboardNotifications from "."

export const DashboardNotificationsAndModals = () => {
  const [shouldRender, setShouldRender] = useState(false)

  useEffect(() => {
    // delay the display of modals to prevent slowing down the initial render
    const timeout = setTimeout(() => {
      setShouldRender(true)
    }, 100)

    return () => {
      clearTimeout(timeout)
    }
  }, [])

  if (!shouldRender) return null

  return (
    <Suspense fallback={<SuspenseTracker name="DashboardNotificationsAndModals" />}>
      {/* this actually needs renders in place at the bottom of the page */}
      <DashboardNotifications />
      {/* below components can be rendered from anywhere */}
      <AccountExportModal />
      <AccountRemoveModal />
      <AccountRenameModal />
      <RenameFolderModal />
      <DeleteFolderModal />
      <BittensorBondModal />
      <RegisterSubnetModal />
      <BondModal />
      <CopyAddressModal />
      <ExplorerNetworkPickerModal />
      <GetStartedModals />
      <SwapModal />
      <UnbondModal />
      <PayoutModal />
    </Suspense>
  )
}
