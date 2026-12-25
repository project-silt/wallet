import { SIGNING_TYPES } from "@core/domains/signing/types"
import { AUTH_PREFIX } from "@core/domains/sitesAuthorised/types"
import { api } from "@ui/api"
import { FadeIn } from "@ui/components/FadeIn"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { AccountExportModal } from "@ui/domains/Account/AccountExportModal"
import { AccountRemoveModal } from "@ui/domains/Account/AccountRemoveModal"
import { AccountRenameModal } from "@ui/domains/Account/AccountRenameModal"
import { DeleteFolderModal } from "@ui/domains/Account/DeleteFolderModal"
import { RenameFolderModal } from "@ui/domains/Account/RenameFolderModal"
import { CopyAddressModal } from "@ui/domains/CopyAddress"
import { BittensorBondModal } from "@ui/domains/Staking/Bittensor/BittensorBondModal"
import { BondModal } from "@ui/domains/Staking/Bond/BondModal"
import { PayoutModal } from "@ui/domains/Staking/Payout/PayoutModal"
import { UnbondModal } from "@ui/domains/Staking/Unbond/UnbondModal"
import { SwapModal } from "@ui/domains/Swap/components/SwapModal"
import { ExplorerNetworkPickerModal } from "@ui/domains/ViewOnExplorer"
import { useLoginCheck } from "@ui/hooks/useLoginCheck"
import { Suspense, useEffect } from "react"
import { Navigate, Route, Routes } from "react-router-dom"

import { Connect } from "./pages/Connect"
import { DappRedirect } from "./pages/DappRedirect"
import { LearnMorePage } from "./pages/LearnMore/LearnMore"
import { LoginViewManager } from "./pages/Login"
import { ManageAccountsPage } from "./pages/ManageAccounts"
import { Portfolio } from "./pages/Portfolio"
import { SendFundsPage } from "./pages/SendFunds"
import { SubstrateSignRequest } from "./pages/Sign/substrate"
import { TxHistoryPage } from "./pages/TxHistory"

const Popup = () => {
  const { isLoggedIn, isOnboarded } = useLoginCheck()

  // force onboarding if not onboarded
  useEffect(() => {
    if (!isOnboarded) {
      // give focus to the onboarding tab
      api.onboardOpen()
      // most browsers automatically close the extension popup when giving focus to the onboarding tab
      // but on firefox, we need to close the window explicitely
      window.close()
    }
  }, [isOnboarded])

  if (!isLoggedIn) return <LoginViewManager />

  return (
    <FadeIn className="h-full w-full">
      <Suspense fallback={<SuspenseTracker name="Routes" />}>
        <Routes>
          <Route path="portfolio/*" element={<Portfolio />} />
          <Route path={`${AUTH_PREFIX}/:id`} element={<Connect />} />
          <Route path={`${SIGNING_TYPES.SUBSTRATE_SIGN}/:id`} element={<SubstrateSignRequest />} />
          <Route path="dapp" element={<DappRedirect />} />
          <Route path="learn-more" element={<LearnMorePage />} />
          <Route path="manage-accounts" element={<ManageAccountsPage />} />
          <Route path="tx-history" element={<TxHistoryPage />} />
          <Route path="send/*" element={<SendFundsPage />} />
          <Route path="*" element={<Navigate to="/portfolio" replace />} />
        </Routes>
      </Suspense>
      <Suspense fallback={<SuspenseTracker name="Modals & alerts" />}>
        <AccountExportModal />
        <AccountRemoveModal />
        <AccountRenameModal />
        <RenameFolderModal />
        <DeleteFolderModal />
        <BittensorBondModal />
        <BondModal />
        <CopyAddressModal />
        <ExplorerNetworkPickerModal />
        <SwapModal />
        <UnbondModal />
        <PayoutModal />
      </Suspense>
    </FadeIn>
  )
}

export default Popup
