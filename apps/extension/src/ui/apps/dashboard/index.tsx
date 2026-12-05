import { api } from "@ui/api"
import { FullScreenLocked } from "@ui/components/FullScreenLocked"
import { NavigateWithQuery } from "@ui/components/NavigateWithQuery"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { DatabaseErrorAlert } from "@ui/domains/Settings/DatabaseErrorAlert"
import { MigrationProgress } from "@ui/domains/System/MigrationProgress"
import { useLoginCheck } from "@ui/hooks/useLoginCheck"
import { type FC, type PropsWithChildren, Suspense, useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Navigate, Route, Routes } from "react-router-dom"

import { AccountAddMenu } from "./routes/AccountAdd"
import { PortfolioRoutes } from "./routes/Portfolio"
import { AboutPage } from "./routes/Settings/AboutPage"
import { AccountsPage } from "./routes/Settings/Accounts"
import { AutoLockTimerPage } from "./routes/Settings/AutoLockTimerPage"
import { ChangePasswordPage } from "./routes/Settings/ChangePasswordPage"
import { GeneralPage } from "./routes/Settings/GeneralPage"
import { LanguagePage } from "./routes/Settings/LanguagePage"
import { MnemonicsPage } from "./routes/Settings/Mnemonics/MnemonicsPage"
import { SecurityPrivacyPage } from "./routes/Settings/SecurityPrivacyPage"

import { SiltNetworkPage } from "./routes/Settings/SiltNetworkPage"

const DashboardInner = () => {
  return (
    <Suspense fallback={<SuspenseTracker name="Dashboard" />}>
      <Routes>
        <Route path="portfolio/*" element={<PortfolioRoutes />} />
        <Route path="tx-history/*" element={<Navigate to="/portfolio?silt=activity" replace />} />
        <Route path="accounts/add/*" element={<AccountAddMenu />} />
        <Route path="accounts/*" element={<Navigate to="/settings/accounts" replace />} />
        <Route path="settings">
          <Route index element={<Navigate to="general" replace />} />
          <Route path="general" element={<GeneralPage />} />
          <Route path="general/language" element={<LanguagePage />} />
          <Route path="accounts" element={<AccountsPage />} />
          <Route path="mnemonics" element={<MnemonicsPage />} />
          <Route path="security-privacy-settings" element={<SecurityPrivacyPage />} />
          <Route path="security-privacy-settings/change-password" element={<ChangePasswordPage />} />
          <Route path="security-privacy-settings/autolock" element={<AutoLockTimerPage />} />
          <Route path="network" element={<SiltNetworkPage />} />
          <Route path="networks-tokens/*" element={<Navigate to="/settings/network" replace />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="change-password" element={<Navigate to="security-privacy-settings/change-password" replace />} />
          <Route path="autolock" element={<Navigate to="security-privacy-settings/autolock" replace />} />
          <Route path="*" element={<Navigate to="/settings/general" replace />} />
        </Route>
        <Route path="networks/*" element={<Navigate to="/settings/network" replace />} />
        <Route path="*" element={<NavigateWithQuery url="/portfolio" replace />} />
      </Routes>
    </Suspense>
  )
}

const LoginChecker: FC<PropsWithChildren> = ({ children }) => {
  const { t } = useTranslation()
  const { isLoggedIn, isOnboarded, isMigrating } = useLoginCheck()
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
    return <FullScreenLocked title={t("Waiting")} subtitle={t("Unlock Silt Wallet to continue")} />

  if (isMigrating) return <MigrationProgress />

  return <>{children}</>
}

const Dashboard = () => (
  <>
    <LoginChecker>
      <DashboardInner />
    </LoginChecker>
    <DatabaseErrorAlert container="fullscreen" />
  </>
)

export default Dashboard
