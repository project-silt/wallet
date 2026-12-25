import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { Spacer } from "@ui/components/Spacer"
import { AccountAddJson } from "@ui/domains/Account/AccountAdd/AccountAddJson"
import { useSelectAccountAndNavigate } from "@ui/hooks/useSelectAccountAndNavigate"
import { useTranslation } from "react-i18next"

const Content = () => {
  const { t } = useTranslation()
  const { setAddress } = useSelectAccountAndNavigate("/portfolio")

  return (
    <>
      <HeaderBlock
        title={t("Import a backup file")}
        text={t("Choose the backup file of your mining account from the first Silt chain")}
      />
      <Spacer />
      <AccountAddJson onSuccess={setAddress} />
    </>
  )
}

export const AccountAddJsonPage = () => (
  <DashboardLayout sidebar="settings">
    <Content />
  </DashboardLayout>
)
