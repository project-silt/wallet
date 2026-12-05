import { ChevronRightIcon, EyeOffIcon, FlagIcon } from "@talismn/icons"
import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { CtaButton } from "@ui/components/CtaButton"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { Setting } from "@ui/components/Setting"
import { Toggle } from "@ui/components/Toggle"
import { useSetting } from "@ui/state/settings"

const Content = () => {
  const [hideBalances, setHideBalances] = useSetting("hideBalances")
  return (
    <>
      <HeaderBlock title="General" />
      <div className="mt-16 flex flex-col gap-4">
        <Setting iconLeft={EyeOffIcon} title="Blur balances" subtitle="Hide amounts in your Silt portfolio">
          <Toggle aria-label="Blur balances" checked={hideBalances}
            onChange={(event) => setHideBalances(event.target.checked)} />
        </Setting>
        <CtaButton iconLeft={FlagIcon} iconRight={ChevronRightIcon} size="small" subtitle={null} title="Language"
          to="/settings/general/language" />
      </div>
    </>
  )
}

export const GeneralPage = () => <DashboardLayout sidebar="settings"><Content /></DashboardLayout>
