import {
  AlertCircleIcon,
  KeyIcon,
  LockIcon,
  PlusIcon,
  RepeatIcon,
  SendIcon,
  SettingsIcon,
  UsersIcon,
  XIcon,
} from "@talismn/icons"
import { sleep } from "@talismn/util"
import { api } from "@ui/api"
import { Drawer } from "@ui/components/Drawer"
import { IconButton } from "@ui/components/IconButton"
import { Nav, NavItem } from "@ui/components/Nav"
import { BuildVersionPill } from "@ui/domains/Build/BuildVersionPill"
import { NetworkPill } from "@ui/domains/Silt/NetworkPill"
import { useSwapModal } from "@ui/domains/Swap/hooks/useSwapModal"
import { useMnemonicsAllBackedUp } from "@ui/hooks/useMnemonicsAllBackedUp"
import { usePopupNavOpenClose } from "@ui/hooks/usePopupNavOpenClose"
import { useAccounts } from "@ui/state/accounts"
import { SiltWhiteLogo } from "@ui/theme/logos"
import { type FC, useCallback } from "react"
import { useTranslation } from "react-i18next"

export const NavigationDrawer: FC = () => {
  const { t } = useTranslation()
  const { isOpen, close } = usePopupNavOpenClose()
  const ownedAccounts = useAccounts("owned")

  const handleLock = useCallback(async () => {
    api.lock()
    window.close()
  }, [])

  const handleAddAccountClick = useCallback(() => {
    api.dashboardOpen("/accounts/add")
    window.close()
  }, [])

  const handleAddressBookClick = useCallback(() => {
    api.dashboardOpen("/settings/address-book")
    window.close()
  }, [])

  const handleSendFundsClick = useCallback(async () => {
    await api.sendFundsOpen()
    window.close()
  }, [])

  const { open: openSwapModal } = useSwapModal()
  const handleSwapClick = useCallback(async () => {
    openSwapModal({})
    await sleep(150)
    close()
  }, [openSwapModal, close])

  const allBackedUp = useMnemonicsAllBackedUp()
  const handleBackupClick = useCallback(() => {
    api.dashboardOpen("/settings/mnemonics")
    window.close()
  }, [])

  const handleSettingsClick = useCallback(() => {
    api.dashboardOpen("/settings/general")
    window.close()
  }, [])

  return (
    <Drawer className="h-full" containerId="main" anchor="bottom" isOpen={isOpen} onDismiss={close}>
      <div className="flex h-full w-full flex-col bg-black">
        <header className="box-border flex h-36 w-full items-center justify-between gap-6 border-grey-800 border-b px-12">
          <SiltWhiteLogo className="h-6.25 w-auto" />
          <BuildVersionPill className="bg-primary/20 text-primary hover:bg-primary/30" />
          <NetworkPill />
          <div className="grow"></div>
          <IconButton onClick={close} aria-label={t("Close menu")}>
            <XIcon />
          </IconButton>
        </header>
        <div className="w-full grow overflow-hidden">
          {/* buttons must shrink height if necessary */}
          <Nav className="flex size-full flex-col overflow-hidden p-4">
            <NavItem icon={<PlusIcon />} onClick={handleAddAccountClick}>
              {t("Add account")}
            </NavItem>
            {!!ownedAccounts.length && (
              <NavItem icon={<SendIcon />} onClick={handleSendFundsClick}>
                {t("Send funds")}
              </NavItem>
            )}
            <NavItem icon={<RepeatIcon />} onClick={handleSwapClick}>
              {t("Swap")}
            </NavItem>
            <NavItem icon={<UsersIcon />} onClick={handleAddressBookClick}>
              {t("Address book")}
            </NavItem>
            <NavItem icon={<KeyIcon />} onClick={handleBackupClick}>
              <span className="flex items-center">
                {t("Back up wallet")}
                {!allBackedUp && <AlertCircleIcon className="ml-2 inline text-primary text-sm" />}
              </span>
            </NavItem>
            <NavItem icon={<SettingsIcon />} onClick={handleSettingsClick}>
              {t("All settings")}
            </NavItem>
          </Nav>
        </div>
        <footer>
          <button
            type="button"
            className="flex w-full flex-col items-center text-body-secondary hover:bg-grey-800 hover:text-body"
            onClick={handleLock}
          >
            <div className="h-0 w-11/12 border border-grey-800 border-t" />
            <div className="flex w-full items-center justify-center gap-4 p-10">
              <LockIcon className="text-md" />
              <span>{t("Lock wallet")}</span>
            </div>
          </button>
        </footer>
      </div>
    </Drawer>
  )
}
