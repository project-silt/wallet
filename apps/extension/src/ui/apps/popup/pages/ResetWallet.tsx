import { AlertTriangleIcon, ChevronLeftIcon, LockIcon } from "@talismn/icons"
import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { Drawer } from "@ui/components/Drawer"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { IconButton } from "@ui/components/IconButton"
import { useAnalytics } from "@ui/hooks/useAnalytics"
import { useOpenClose } from "@ui/hooks/useOpenClose"
import { type ChangeEventHandler, useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { PopupContent, PopupFooter, PopupLayout } from "../Layout/PopupLayout"

const ConfirmDrawer = ({
  isOpen,
  closeResetWallet,
}: {
  isOpen: boolean
  closeResetWallet: () => void
}) => {
  const { t } = useTranslation()
  const [confirmText, setConfirmText] = useState<string>("")
  const [resetting, setResetting] = useState(false)
  const [resetError, setResetError] = useState(false)

  const handleTextChange: ChangeEventHandler<HTMLInputElement> = useCallback((e) => {
    setConfirmText(e.target.value)
    setResetError(false)
  }, [])

  const isMatch = confirmText.toLowerCase() === "reset wallet"

  const handleReset = useCallback(async () => {
    if (!isOpen || !isMatch || resetting) return
    setResetting(true)
    setResetError(false)
    try {
      await api.resetWallet()
      window.close()
    } catch {
      setResetting(false)
      setResetError(true)
    }
  }, [isOpen, isMatch, resetting])

  return (
    <Drawer isOpen={isOpen} anchor="bottom">
      <div className="items-center rounded-t-xl bg-grey-800 p-12 pt-12">
        <div className="flex flex-col items-center gap-12 px-12 text-center">
          <div className="text-3xl">
            <AlertTriangleIcon className="text-[3rem] text-brand-orange" />
          </div>
          <div className="max-w-75 font-bold text-white leading-11">
            {t("Are you sure you want to reset your Silt Wallet?")}
          </div>
        </div>
        <div className="my-8 text-body-secondary text-sm">
          <p className="px-4 text-center">
            {t(
              "Reset clears your saved accounts and wallet password from this browser. Your funds stay on Silt."
            )}
          </p>
          <label className="mt-12 block text-center" htmlFor="silt-reset-confirm">
            {t("Type '{{resetWalletText}}' below to continue", { resetWalletText: "Reset wallet" })}
          </label>
        </div>
        <FormFieldInputText id="silt-reset-confirm" disabled={resetting} value={confirmText} onChange={handleTextChange} placeholder={"Reset wallet"} />
        {resetError && <p role="alert" className="mt-4 text-sm text-alert-warn">{t("Could not finish resetting the wallet. Try again.")}</p>}
        <div className="mt-12 flex flex-col gap-8">
          <Button
            type="submit"
            className="h-24 enabled:bg-brand-orange! enabled:text-white hover:enabled:bg-brand-orange/80!"
            fullWidth
            onClick={handleReset}
            primary={isMatch}
            processing={resetting}
            disabled={!isMatch || resetting}
          >
            {t("Reset Wallet")}
          </Button>
          <Button className="h-24" fullWidth disabled={resetting} onClick={() => {
            setConfirmText("")
            setResetError(false)
            closeResetWallet()
          }}>
            {t("Cancel")}
          </Button>
        </div>
      </div>
    </Drawer>
  )
}

export const ResetWallet = ({ closeResetWallet }: { closeResetWallet: () => void }) => {
  const { t } = useTranslation()
  const { popupOpenEvent } = useAnalytics()
  const { open, isOpen } = useOpenClose()

  useEffect(() => {
    popupOpenEvent("reset wallet")
  }, [popupOpenEvent])

  return (
    <PopupLayout>
      <div className="flex h-32 items-center justify-center px-12 pr-[16px] text-body-secondary">
        <IconButton aria-label={t("Back to unlock")} onClick={closeResetWallet}>
          <ChevronLeftIcon />
        </IconButton>
        <span className="grow pr-[24px] text-center">{t("Reset Wallet")}</span>
      </div>
      <PopupContent>
        <div className="flex h-full flex-col items-center justify-end gap-16 pb-8">
          <LockIcon className="text-[3rem] text-primary-500" />
          <div className="font-bold text-lg">{t("Forgot your password?")}</div>
          <div className="space-y-12 text-body-secondary">
            <p className="text-center">
              {t(
                "You can try another password, or reset Silt Wallet to clear your saved accounts and wallet password from this browser. Your funds stay on Silt."
              )}
            </p>
            <p className="text-center">
              {t(
                "Before resetting, make sure you have each account’s recovery phrase or its encrypted backup and backup password. To add a watch-only account again, you only need its public address."
              )}
            </p>
          </div>
        </div>
      </PopupContent>
      <PopupFooter className="flex flex-col gap-8">
        <Button fullWidth primary onClick={open} className="h-24">
          {t("Reset Wallet")}
        </Button>
        <Button fullWidth onClick={closeResetWallet} className="h-24">
          {t("Cancel")}
        </Button>
      </PopupFooter>
      <ConfirmDrawer isOpen={isOpen} closeResetWallet={closeResetWallet} />
    </PopupLayout>
  )
}
