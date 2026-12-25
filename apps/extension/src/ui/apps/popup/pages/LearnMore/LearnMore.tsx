import { ChevronLeftIcon } from "@talismn/icons"
import { api } from "@ui/api"
import { IconButton } from "@ui/components/IconButton"
import { LearnMoreContent } from "@ui/domains/Portfolio/GetStarted/LearnMore/LearnMoreContent"
import { useCallback } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { PopupContent, PopupLayout } from "../../Layout/PopupLayout"

const newGoToFn = (dashboardPath: string) => () => {
  return api.dashboardOpen(dashboardPath)
}
const goToSettingsAccounts = newGoToFn("/settings/accounts")
const goToSettingsMnemonics = newGoToFn("/settings/mnemonics")

const Header = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const goToPortfolio = useCallback(() => {
    return navigate("/portfolio")
  }, [navigate])

  return (
    <header className="my-8 flex h-[2.25rem] w-full shrink-0 items-center justify-between gap-4 px-8">
      <div className="flex-1">
        <IconButton onClick={goToPortfolio}>
          <ChevronLeftIcon />
        </IconButton>
      </div>
      <div className="font-bold">{t("Learn more")}</div>
      <div className="flex-1 text-right">
        <span />
      </div>
    </header>
  )
}

export const LearnMorePage = () => (
  <PopupLayout>
    <Header />
    <PopupContent>
      <LearnMoreContent
        onManageAccountsClick={goToSettingsAccounts}
        onMnemonicsClick={goToSettingsMnemonics}
      />
    </PopupContent>
  </PopupLayout>
)
