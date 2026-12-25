import { CoinsIcon, EyeOffIcon, LayersIcon, ShieldIcon, ToolIcon, UserIcon } from "@talismn/icons"
import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { Button } from "@ui/components/Button"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { Modal } from "@ui/components/Modal"
import { ModalDialog } from "@ui/components/ModalDialog"
import { Setting } from "@ui/components/Setting"
import { Toggle } from "@ui/components/Toggle"
import { AvatarTypeSelect } from "@ui/domains/Settings/AvatarTypeSelect"
import { confirmStepOn } from "@ui/domains/Transactions/ConfirmStep"
import { useSetting } from "@ui/state/settings"
import { useState } from "react"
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
  const [confirmTwice, setConfirmTwice] = useSetting("confirmEveryTransaction")
  // turning the second Confirm step off asks first; turning it on doesn't (4.5.0)
  const [askOff, setAskOff] = useState(false)

  return (
    <>
      <HeaderBlock title={t("General")} text={t("General settings")} />
      <div className="mt-16 flex flex-col gap-4">
        <Setting
          iconLeft={ShieldIcon}
          title={t("Confirm every transaction twice")}
          subtitle={t("After the review, ask once more before anything is signed")}
        >
          <Toggle
            aria-label={t("Confirm every transaction twice")}
            data-testid="confirm-twice-toggle"
            checked={confirmStepOn(confirmTwice)}
            onChange={(e) => (e.target.checked ? setConfirmTwice(true) : setAskOff(true))}
          />
        </Setting>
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
      <Modal isOpen={askOff} onDismiss={() => setAskOff(false)}>
        <ModalDialog title={t("Turn off the second Confirm?")} onClose={() => setAskOff(false)}>
          <div className="text-body-secondary text-sm" data-testid="confirm-twice-off">
            <p>
              {t(
                "Transactions will be signed straight from the review screen. The review and every warning still show."
              )}
            </p>
            <div className="mt-8 grid grid-cols-2 gap-8">
              <Button type="button" onClick={() => setAskOff(false)}>
                {t("Keep it on")}
              </Button>
              <Button
                primary
                data-testid="confirm-twice-off-yes"
                onClick={() => {
                  setConfirmTwice(false)
                  setAskOff(false)
                }}
              >
                {t("Turn off")}
              </Button>
            </div>
          </div>
        </ModalDialog>
      </Modal>
    </>
  )
}
