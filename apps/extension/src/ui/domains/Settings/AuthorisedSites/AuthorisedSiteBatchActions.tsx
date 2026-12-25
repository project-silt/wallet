import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { Modal } from "@ui/components/Modal"
import { ModalDialog } from "@ui/components/ModalDialog"
import { notify } from "@ui/components/Notifications"
import { useOpenClose } from "@ui/hooks/useOpenClose"
import { useAuthorisedSites } from "@ui/state/authorisedSites"
import { type FC, type ReactNode, useCallback } from "react"
import { Trans, useTranslation } from "react-i18next"

const BatchActionButton: FC<{
  confirmTitle: ReactNode
  confirmDescription: ReactNode
  confirmBtnText: ReactNode
  children: ReactNode
  className?: string
  handler: () => Promise<boolean>
}> = ({ confirmTitle, confirmDescription, confirmBtnText, children, className, handler }) => {
  const { t } = useTranslation()
  const { isOpen, open, close } = useOpenClose()

  const handlerConfirm = useCallback(async () => {
    if (await handler()) close()
  }, [close, handler])

  return (
    <>
      <button type="button" onClick={open} className={className}>
        {children}
      </button>
      <Modal isOpen={isOpen} onDismiss={close}>
        <ModalDialog onClose={close} title={confirmTitle} className="border border-grey-800">
          <p className="text-body-secondary">{confirmDescription}</p>
          <div className="mt-8 grid grid-cols-2 gap-8">
            <Button onClick={close}>{t("Cancel")}</Button>
            <Button primary onClick={handlerConfirm}>
              {confirmBtnText}
            </Button>
          </div>
        </ModalDialog>
      </Modal>
    </>
  )
}

export const AuthorisedSitesBatchActions: FC = () => {
  const { t } = useTranslation()
  const sites = useAuthorisedSites()

  const handleForgetAll = useCallback(async () => {
    try {
      await Promise.all(Object.keys(sites).map((id) => api.dappRevoke(id)))
      return true
    } catch {
      notify({ type: "error", title: t("Error"), subtitle: t("Failed to forget all sites") })
      return false
    }
  }, [sites, t])

  const handleDisconnectAll = useCallback(async () => {
    try {
      await Promise.all(Object.keys(sites).map((id) => api.dappSiteAccounts(id, [])))
      return true
    } catch {
      notify({ type: "error", title: t("Error"), subtitle: t("Failed to disconnect all sites") })
      return false
    }
  }, [sites, t])

  return (
    <div className="flex gap-2.5 text-grey-500 text-xs">
      <BatchActionButton
        confirmTitle={t("Forget all sites")}
        confirmDescription={
          <Trans
            t={t}
            components={{ Highlight: <span className="text-body"></span> }}
            defaults="Are you sure you want to forget all sites?"
          />
        }
        confirmBtnText={t("Continue")}
        handler={handleForgetAll}
        className="hover:text-body"
      >
        {t("Forget all sites")}
      </BatchActionButton>
      <div className="w-0.5 bg-grey-700 py-1"></div>
      <BatchActionButton
        confirmTitle={t("Disconnect all sites")}
        confirmDescription={
          <Trans
            t={t}
            components={{ Highlight: <span className="text-body"></span> }}
            defaults="Are you sure you want to disconnect from all sites?"
          />
        }
        confirmBtnText={t("Continue")}
        handler={handleDisconnectAll}
        className="hover:text-body"
      >
        {t("Disconnect all sites")}
      </BatchActionButton>
    </div>
  )
}
