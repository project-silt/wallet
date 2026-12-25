import { ChevronRightIcon, ClockIcon, LockIcon } from "@talismn/icons"
import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { CtaButton } from "@ui/components/CtaButton"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { Spacer } from "@ui/components/Spacer"
import { useMnemonicsAllBackedUp } from "@ui/hooks/useMnemonicsAllBackedUp"
import { useTranslation } from "react-i18next"

const Content = () => {
  const { t } = useTranslation()

  const allBackedUp = useMnemonicsAllBackedUp()

  return (
    <>
      <HeaderBlock
        title={t("Security and privacy")}
        text={t("Control security and privacy preferences")}
      />
      <Spacer large />
      <div className="flex flex-col gap-4">
        <CtaButton
          iconLeft={LockIcon}
          iconRight={ChevronRightIcon}
          title={t("Change password")}
          data-testid="change-password-button"
          subtitle={
            allBackedUp
              ? t("Change your Silt Wallet password")
              : t("Please back up your recovery words before you change your password.")
          }
          to={`/settings/security-privacy-settings/change-password`}
          disabled={!allBackedUp}
        />
        <CtaButton
          iconLeft={ClockIcon}
          iconRight={ChevronRightIcon}
          title={t("Auto-lock timer")}
          subtitle={t("Lock Silt Wallet when you haven't used it for a while")}
          to={`/settings/security-privacy-settings/autolock`}
        />
      </div>
    </>
  )
}

export const SecurityPrivacyPage = () => (
  <DashboardLayout sidebar="settings">
    <Content />
  </DashboardLayout>
)
