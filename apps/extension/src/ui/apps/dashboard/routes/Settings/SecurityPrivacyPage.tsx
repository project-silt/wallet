import { ChevronRightIcon, ClockIcon, LockIcon } from "@talismn/icons"
import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { CtaButton } from "@ui/components/CtaButton"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { useMnemonicsAllBackedUp } from "@ui/hooks/useMnemonicsAllBackedUp"
import { useTranslation } from "react-i18next"

export const SecurityPrivacyPage = () => {
  const { t } = useTranslation()
  const allBackedUp = useMnemonicsAllBackedUp()
  return (
    <DashboardLayout sidebar="settings">
      <HeaderBlock title="Security & Privacy" />
      <div className="mt-12 flex flex-col gap-4">
        <CtaButton
          iconLeft={LockIcon}
          iconRight={ChevronRightIcon}
          title={t("Change password")}
          data-testid="change-password-button"
          subtitle={
            allBackedUp
              ? t("Change your Silt Wallet password")
              : t("Please back up your recovery phrase before you change your password.")
          }
          to={`/settings/security-privacy-settings/change-password`}
          disabled={!allBackedUp}
        />
        <CtaButton
          iconLeft={ClockIcon}
          iconRight={ChevronRightIcon}
          title={t("Auto-lock timer")}
          subtitle={t("Set a timer to automatically lock your Silt Wallet")}
          to={`/settings/security-privacy-settings/autolock`}
        />
      </div>
    </DashboardLayout>
  )
}
