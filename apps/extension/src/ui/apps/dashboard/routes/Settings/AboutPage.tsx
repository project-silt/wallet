import { PRIVACY_POLICY_URL, RELEASE_NOTES_URL, SUPPORT_URL } from "@common/constants"
import { ExternalLinkIcon, GitPullRequestIcon, HelpCircleIcon } from "@talismn/icons"
import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { CtaButton } from "@ui/components/CtaButton"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { SiltMonoIcon } from "@ui/theme/logos"
import { useTranslation } from "react-i18next"

const Content = () => {
  const { t } = useTranslation()
  return (
    <>
      <HeaderBlock title={t("About")} />
      <div className="mt-4 mb-12 flex flex-col gap-4 text-body-secondary text-sm">
        <p>
          {t(
            "Silt Wallet keeps your SILT and subnet tokens. Its interface is based on Talisman Wallet, under the GPL-3.0 licence."
          )}
        </p>
      </div>
      <div className="flex flex-col gap-4">
        <CtaButton
          title={t("Privacy policy")}
          subtitle={t("Read our privacy policy")}
          to={PRIVACY_POLICY_URL}
          iconLeft={SiltMonoIcon}
          iconRight={ExternalLinkIcon}
        />
        <CtaButton
          title={t("Changelog")}
          subtitle={t("Review wallet release notes")}
          to={RELEASE_NOTES_URL}
          iconLeft={GitPullRequestIcon}
          iconRight={ExternalLinkIcon}
        />
        <CtaButton
          title={t("Help and support")}
          subtitle={t("For help and support please open an issue on GitHub")}
          to={SUPPORT_URL}
          iconLeft={HelpCircleIcon}
          iconRight={ExternalLinkIcon}
        />
      </div>
    </>
  )
}

export const AboutPage = () => (
  <DashboardLayout sidebar="settings">
    <Content />
  </DashboardLayout>
)
