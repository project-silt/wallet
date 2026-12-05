import { ChevronLeftIcon } from "@talismn/icons"
import { type AnalyticsPage, sendAnalyticsEvent } from "@ui/api/analytics"
import { IconButton } from "@ui/components/IconButton"
import {
  ManageAccountsLists,
  ManageAccountsProvider,
  ManageAccountsToolbar,
} from "@ui/domains/Account/ManageAccounts"
import { NewFolderModal } from "@ui/domains/Account/NewFolderModal"
import { useCallback } from "react"
import { useTranslation } from "react-i18next"
import { useLocation, useNavigate } from "react-router-dom"

import { PopupContent, PopupLayout } from "../Layout/PopupLayout"

const ANALYTICS_PAGE: AnalyticsPage = {
  container: "Popup",
  feature: "Portfolio",
  featureVersion: 2,
  page: "Manage Accounts",
}

const Header = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { state } = useLocation()

  const goToPortfolio = useCallback(() => {
    sendAnalyticsEvent({ ...ANALYTICS_PAGE, name: "Goto", action: "Portfolio (back)" })
    if (state?.fromWallet) return navigate(-1)
    return navigate("/portfolio", { replace: true })
  }, [navigate, state])

  return (
    <header className="my-8 flex h-[2.25rem] w-full shrink-0 items-center gap-3 px-8">
      <IconButton aria-label={t("Back to portfolio")} onClick={goToPortfolio}>
        <ChevronLeftIcon />
      </IconButton>
      <div className="font-bold">{t("Manage Accounts")}</div>
    </header>
  )
}

export const ManageAccountsPage = () => (
  <PopupLayout>
    <Header />
    <PopupContent>
      <ManageAccountsProvider>
        <ManageAccountsToolbar analytics={ANALYTICS_PAGE} />
        <ManageAccountsLists className="py-8" />
      </ManageAccountsProvider>
    </PopupContent>
    <NewFolderModal />
  </PopupLayout>
)
