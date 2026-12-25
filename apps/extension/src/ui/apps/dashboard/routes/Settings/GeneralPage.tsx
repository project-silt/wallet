import { CoinsIcon, EyeOffIcon, LayersIcon, ToolIcon, UserIcon } from "@talismn/icons"
import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { Setting } from "@ui/components/Setting"
import { Toggle } from "@ui/components/Toggle"
import { AvatarTypeSelect } from "@ui/domains/Settings/AvatarTypeSelect"
import { useSetting } from "@ui/state/settings"
import { useTranslation } from "react-i18next"

export const GeneralPage = () => (
  <DashboardLayout sidebar="settings">
    <Content />
  </DashboardLayout>
)

const Content = () => {
  const { t } = useTranslation()
  const [hideBalances, setHideBalances] = useSetting("hideBalances")
  const [hideDust, setHideDust] = useSetting("hideDust")
  const [identiconType, setIdenticonType] = useSetting("identiconType")
  const [developerMode, setDeveloperMode] = useSetting("developerMode")
  const [subnetMode, setSubnetMode] = useSetting("subnetDeveloperMode")

  return (
    <>
      <HeaderBlock title={t("General")} text={t("General settings")} />
      <div className="mt-16 flex flex-col gap-4">
        <Setting
          iconLeft={EyeOffIcon}
          title={t("Blur balances")}
          subtitle={t("Conceal your portfolio and account balances")}
        >
          <Toggle checked={hideBalances} onChange={(e) => setHideBalances(e.target.checked)} />
        </Setting>
        <Setting
          iconLeft={CoinsIcon}
          title={t("Hide small balances")}
          subtitle={t("Hide tokens with a balance below 1 SILT")}
        >
          <Toggle checked={hideDust} onChange={(e) => setHideDust(e.target.checked)} />
        </Setting>
        <Setting
          iconLeft={UserIcon}
          title={t("Account avatars")}
          subtitle={t("Choose between orbs and patterned icons")}
        >
          <AvatarTypeSelect selectedType={identiconType} onChange={setIdenticonType} />
        </Setting>
        <Setting
          iconLeft={ToolIcon}
          title={t("Developer mode")}
          subtitle={t("Allow connecting to sites with watch-only accounts")}
        >
          <Toggle checked={developerMode} onChange={(e) => setDeveloperMode(e.target.checked)} />
        </Setting>
        <Setting
          iconLeft={LayersIcon}
          title={t("Subnet developer mode")}
          subtitle={t("Tools for miners, validators and subnet owners")}
        >
          <Toggle
            aria-label={t("Subnet developer mode")}
            checked={subnetMode === true}
            onChange={(e) => setSubnetMode(e.target.checked)}
          />
        </Setting>
      </div>
    </>
  )
}
