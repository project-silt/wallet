import { useNavigate } from "react-router-dom"
import { createSiltAccount } from "@ui/domains/Silt/selection"
import { Button } from "@ui/components/Button"
import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { AccountCreateMenu } from "@ui/domains/Account/AccountAdd"
import { useBalancesHydrate } from "@ui/state/balances"
import { useTranslation } from "react-i18next"

const Content = () => {
  useBalancesHydrate() // preload
  const { t } = useTranslation()
  const navigate = useNavigate()

  return (
    <div className="flex flex-col gap-16">
      <HeaderBlock
        title={t("Add Account")}
        text={t("Create a new account or import an existing account")}
      />
      <Button id="silt-add" primary onClick={createSiltAccount}>
        Create or import a Silt account
      </Button>
      <Button
        id="silt-watch-add"
        onClick={() => navigate("/accounts/add/watched?platform=polkadot&silt=watch")}
      >
        Watch a Silt address
      </Button>
      <AccountCreateMenu />
    </div>
  )
}

export const AccountAddMenu = () => {
  return (
    <DashboardLayout sidebar="settings">
      <Content />
    </DashboardLayout>
  )
}
