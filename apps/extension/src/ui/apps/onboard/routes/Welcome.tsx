import { PRIVACY_POLICY_URL } from "@common/constants"
import { Button } from "@ui/components/Button"
import { SiltWhiteLargeLogo } from "@ui/theme/logos"
import { useCallback, useEffect } from "react"
import { Trans, useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { useOnboard } from "../context"
import { OnboardLayout } from "../OnboardLayout"

export const WelcomePage = () => {
  const { t } = useTranslation()
  const { reset, setStage, updateData } = useOnboard()
  const navigate = useNavigate()

  const start = useCallback(
    (method: "new" | "import" | "watch") => () => {
      reset()
      updateData({ method })
      navigate("/password")
    },
    [navigate, reset, updateData]
  )

  useEffect(() => {
    setStage(0)
  }, [setStage])

  return (
    <OnboardLayout>
      <div className="my-40 flex flex-col items-center justify-center gap-20">
        <div className="welcome-text flex select-none flex-col items-center gap-14 text-center xl:w-190">
          <div className="flex flex-col items-center gap-10 text-white xl:w-163">
            <SiltWhiteLargeLogo className="h-auto w-96" />
            <div className="font-whyteInkTrap text-[5rem] leading-none tracking-tight lg:text-[7.5rem]">
              <Trans
                t={t}
                defaults="Silt made <YellowText>easy</YellowText>"
                components={{
                  YellowText: <span className="text-primary" />,
                }}
              />
            </div>
          </div>
          <div className="welcome-subtitle text-[1.25rem] lg:text-[1.75rem]">
            {t("Silt Wallet holds your SILT and your subnet tokens")}
          </div>
        </div>
        <div className="welcome-button flex w-110 max-w-full flex-col gap-8">
          <Button primary onClick={start("new")} data-testid="onboarding-new-wallet-button">
            {t("Create a new wallet")}
          </Button>
          <Button onClick={start("import")} data-testid="onboarding-import-wallet-button">
            {t("Import an existing wallet")}
          </Button>
          <button
            type="button"
            onClick={start("watch")}
            className="text-body-secondary text-sm underline hover:text-body"
            data-testid="onboarding-watch-button"
          >
            {t("Just watch an address")}
          </button>
          <div className="text-center text-body-secondary text-sm leading-10">
            <Trans t={t}>
              By continuing, you agree to the{" "}
              <a
                href={PRIVACY_POLICY_URL}
                target="_blank"
                rel="noreferrer noopener"
                className="text-body"
              >
                Privacy policy
              </a>
            </Trans>
          </div>
        </div>
      </div>
    </OnboardLayout>
  )
}
