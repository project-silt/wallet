import { api } from "@ui/api"
import { FullScreenLocked } from "@ui/components/FullScreenLocked"
import { NavigateWithQuery } from "@ui/components/NavigateWithQuery"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { useLoginCheck } from "@ui/hooks/useLoginCheck"
import { type FC, type PropsWithChildren, Suspense, useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Navigate, Route, Routes } from "react-router-dom"

import { AccountAddMenu } from "./routes/AccountAdd"
import { AccountAddDerivedPage } from "./routes/AccountAdd/AccountAddDerivedPage"
import { AccountAddJsonPage } from "./routes/AccountAdd/AccountAddJsonPage"
import { AccountAddMnemonicDashboardWizard } from "./routes/AccountAdd/AccountAddMnemonicWizard"
import { AccountAddWatchedPage } from "./routes/AccountAdd/AccountAddWatchedPage"
import { PortfolioRoutes } from "./routes/Portfolio"
import { AboutPage } from "./routes/Settings/AboutPage"
import { AccountsPage } from "./routes/Settings/Accounts"
import { AddressBookPage } from "./routes/Settings/AddressBookPage"
import { AppearancePage } from "./routes/Settings/AppearancePage"
import { AutoLockTimerPage } from "./routes/Settings/AutoLockTimerPage"
import { ChangePasswordPage } from "./routes/Settings/ChangePasswordPage"
import { ConnectedSitesPage } from "./routes/Settings/ConnectedSitesPage"
import { GeneralPage } from "./routes/Settings/GeneralPage"
import { MnemonicsPage } from "./routes/Settings/Mnemonics/MnemonicsPage"
import { NetworkPage } from "./routes/Settings/NetworkPage"
import { SecurityPrivacyPage } from "./routes/Settings/SecurityPrivacyPage"
import { SubnetToolsPage } from "./routes/Settings/SubnetToolsPage"
import { TaoDashboardRoutes } from "./routes/TaoDashboard"
import { TxHistory } from "./routes/TxHistory"

const DashboardInner = () => {
  return (
    <Suspense fallback={<SuspenseTracker name="Dashboard" />}>
      <Routes>
        <Route path="portfolio/*" element={<PortfolioRoutes />} />
        <Route path="tx-history/*" element={<TxHistory />} />
        <Route path="bittensor/*" element={<TaoDashboardRoutes />} />
        <Route path="accounts">
          <Route path="add">
            <Route index element={<AccountAddMenu />} />
            <Route path="derived" element={<AccountAddDerivedPage />} />
            <Route path="json" element={<AccountAddJsonPage />} />
            <Route path="mnemonic/*" element={<AccountAddMnemonicDashboardWizard />} />
            <Route path="mined" element={<AccountAddMnemonicDashboardWizard isMined />} />
            <Route path="watched" element={<AccountAddWatchedPage />} />
            <Route path="*" element={<Navigate to="/accounts/add" replace />} />
          </Route>
          <Route path="" element={<NavigateWithQuery url="/portfolio" replace />} />
        </Route>
        <Route path="settings">
          <Route path="" element={<Navigate to="/settings/general" replace />} />
          <Route path="general">
            <Route path="" element={<GeneralPage />} />
            <Route path="*" element={<Navigate to="/settings/general" replace />} />
          </Route>
          <Route path="appearance" element={<AppearancePage />} />
          <Route path="network" element={<NetworkPage />} />
          <Route path="subnet-tools" element={<SubnetToolsPage />} />
          <Route path="address-book" element={<AddressBookPage />} />
          <Route path="connected-sites" element={<ConnectedSitesPage />} />
          <Route path="mnemonics" element={<MnemonicsPage />} />
          <Route path="accounts" element={<AccountsPage />} />
          <Route path="security-privacy-settings">
            <Route path="" element={<SecurityPrivacyPage />} />
            <Route path="change-password" element={<ChangePasswordPage />} />
            <Route path="autolock" element={<AutoLockTimerPage />} />
            <Route
              path="*"
              element={<Navigate to="/settings/security-privacy-settings" replace />}
            />
          </Route>
          <Route path="about" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/settings/general" replace />} />
        </Route>
        <Route path="*" element={<NavigateWithQuery url="/portfolio" replace />} />
      </Routes>
    </Suspense>
  )
}

const LoginChecker: FC<PropsWithChildren> = ({ children }) => {
  const { t } = useTranslation()
  const { isLoggedIn, isOnboarded } = useLoginCheck()
  const wasLoggedIn = useRef(false)

  useEffect(() => {
    if (isLoggedIn) wasLoggedIn.current = true
  }, [isLoggedIn])

  // if we're not onboarded, redirect to onboard
  useEffect(() => {
    if (!isOnboarded)
      window.location.href = window.location.href.replace("dashboard.html", "onboarding.html")
    else if (!isLoggedIn) {
      // if user was logged in and locked the extension from the popup, close the tab
      if (wasLoggedIn.current) window.close()
      // else (open from a bookmark?), prompt login
      else api.promptLogin()
    }
  }, [isLoggedIn, isOnboarded])

  if (!isLoggedIn)
    return <FullScreenLocked title={t("Waiting")} subtitle={t("Please unlock Silt Wallet")} />

  return <>{children}</>
}

const Dashboard = () => (
  <LoginChecker>
    <DashboardInner />
  </LoginChecker>
)

export default Dashboard
