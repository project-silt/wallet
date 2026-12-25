import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { useSelectAccountAndNavigate } from "@ui/hooks/useSelectAccountAndNavigate"
import { lazy } from "react"

const AccountAddMnemonicWizard = lazy(
  () => import("@ui/domains/Account/AccountAdd/AccountAddMnemonic/router")
)

const Content = ({ isMined }: { isMined?: boolean }) => {
  const { setAddress } = useSelectAccountAndNavigate("/portfolio")

  return <AccountAddMnemonicWizard onSuccess={setAddress} isMined={isMined} />
}

export const AccountAddMnemonicDashboardWizard = ({ isMined }: { isMined?: boolean }) => (
  <DashboardLayout sidebar="settings">
    <Content isMined={isMined} />
  </DashboardLayout>
)
