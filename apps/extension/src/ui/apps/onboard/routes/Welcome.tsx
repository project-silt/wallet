import { ArrowRightIcon } from "@talismn/icons"
import type { AnalyticsPage } from "@ui/api/analytics"
import { Button } from "@ui/components/Button"
import { TalismanColouredHandWhiteTextLogo } from "@ui/theme/logos"
import { useEffect } from "react"
import { Trans, useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { useOnboard } from "../context"
import { OnboardLayout } from "../OnboardLayout"

const ANALYTICS_PAGE: AnalyticsPage = {
  container: "Fullscreen",
  feature: "Onboarding",
  featureVersion: 5,
  page: "Onboarding - Step 1 - Welcome",
}

export const WelcomePage = () => {
  const { t } = useTranslation()
  const { reset, setStage } = useOnboard()
  const navigate = useNavigate()

  useEffect(() => {
    setStage(0)
  }, [setStage])

  return (
    <OnboardLayout analytics={ANALYTICS_PAGE}>
      <div className="my-12 flex flex-col sm:my-40 items-center justify-center gap-20">
        <div className="welcome-text flex select-none flex-col items-center gap-14 text-center xl:w-190">
          <div className="flex flex-col items-center gap-10 text-white xl:w-163">
            <TalismanColouredHandWhiteTextLogo className="h-auto w-72" />
            <h1 className="font-whyteInkTrap text-[clamp(3rem,12vw,5rem)] leading-none tracking-tight lg:text-[7.5rem]">
              <Trans t={t} defaults="Welcome to <Accent>Silt</Accent>" components={{ Accent: <span className="text-primary" /> }} />
            </h1>
          </div>
          <div className="welcome-subtitle text-[1.25rem] lg:text-[1.75rem]">
            {t("Watch a public Silt address, or create or restore an account to send SILT, stake and trade.")}
          </div>
        </div>
        <div className="welcome-button flex w-full max-w-110 flex-col gap-8">
          <Button primary icon={ArrowRightIcon} data-testid="onboarding-get-started-button" onClick={() => {
            reset()
            navigate("/password")
          }}>
            {t("Get Started")}
          </Button>
        </div>
      </div>
    </OnboardLayout>
  )
}
