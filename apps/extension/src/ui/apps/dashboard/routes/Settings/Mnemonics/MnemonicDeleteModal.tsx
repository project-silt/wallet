import { AlertTriangleIcon } from "@talismn/icons"
import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { Modal } from "@ui/components/Modal"
import { ModalDialog } from "@ui/components/ModalDialog"
import { notify } from "@ui/components/Notifications"
import { useOpenClose } from "@ui/hooks/useOpenClose"
import { useMnemonic, useMnemonics } from "@ui/state/mnemonics"
import { provideContext } from "@ui/util/provideContext"
import { useCallback, useEffect, useState } from "react"
import { Trans, useTranslation } from "react-i18next"

const useMnemonicDeleteModalProvider = () => {
  const mnemonics = useMnemonics()
  const [mnemonicId, setMnemonicId] = useState<string>()
  const mnemonic = useMnemonic(mnemonicId)

  const { isOpen, open: innerOpen, close } = useOpenClose()

  const open = useCallback(
    (mnemonicId?: string) => {
      setMnemonicId(mnemonicId)
      innerOpen()
    },
    [innerOpen]
  )

  const canDelete = useCallback(
    (mnemonicId: string) => {
      const mnemonic = mnemonics.find((m) => m.id === mnemonicId)
      return !!mnemonic?.confirmed
    },
    [mnemonics]
  )

  return {
    mnemonic,
    isOpen,
    open,
    close,
    canDelete,
  }
}

export const [MnemonicDeleteModalProvider, useMnemonicDeleteModal] = provideContext(
  useMnemonicDeleteModalProvider
)

export const MnemonicDeleteModal = () => {
  const { t } = useTranslation()
  const { mnemonic, close: dismiss, isOpen } = useMnemonicDeleteModal()
  const [confirmation, setConfirmation] = useState({ id: "", text: "" })
  const inputCheck = confirmation.id === mnemonic?.id ? confirmation.text : ""
  const canConfirm = isOpen && mnemonic?.confirmed && inputCheck.trim().toLowerCase() === t("Delete").toLowerCase()
  const close = useCallback(() => {
    setConfirmation({ id: "", text: "" })
    dismiss()
  }, [dismiss])

  // keep name in memory so it can still be displayed while modal is closing
  const [name, setName] = useState<string>()
  useEffect(() => {
    if (mnemonic) setName(mnemonic.name)
  }, [mnemonic])

  const handleConfirmClick = useCallback(async () => {
    try {
      if (!mnemonic || !canConfirm) return
      await api.mnemonicDelete(mnemonic.id)
      close()
    } catch (err) {
      notify({
        type: "error",
        title: t("Failed to delete"),
        subtitle: (err as Error)?.message ?? "",
      })
    }
  }, [canConfirm, close, mnemonic, t])

  return (
    <Modal containerId="main" isOpen={isOpen} onDismiss={close}>
      <ModalDialog
        title={
          <div className="flex items-center gap-4">
            <AlertTriangleIcon className="inline text-brand-orange text-lg" />
            <span>{t("Delete Recovery Phrase")}</span>
          </div>
        }
        onClose={close}
      >
        <p className="text-body-secondary">
          <Trans
            t={t}
            components={{ Highlight: <span className="text-body"></span> }}
            defaults="Are you sure that you want to delete <Highlight>{{name}}</Highlight>?"
            values={{ name }}
          />
        </p>
        <div>
          <div className="mt-12 mb-4 text-body-disabled">{t("Type Delete to continue")}</div>
          <FormFieldInputText
            placeholder={t("Delete")}
            value={inputCheck}
            onChange={(e) => setConfirmation({ id: mnemonic?.id ?? "", text: e.target.value })}
          />
        </div>
        <div className="mt-12 grid grid-cols-2 gap-8">
          <Button onClick={close}>{t("Cancel")}</Button>
          <Button
            primary
            onClick={handleConfirmClick}
            disabled={!canConfirm}
            className="enabled:bg-brand-orange! enabled:text-white hover:enabled:bg-brand-orange/80!"
          >
            {t("Delete")}
          </Button>
        </div>
      </ModalDialog>
    </Modal>
  )
}
