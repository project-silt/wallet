import type { Account } from "@core/domains/keyring/exports"
import { bind } from "@react-rxjs/core"
import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { Modal } from "@ui/components/Modal"
import { ModalDialog } from "@ui/components/ModalDialog"
import { useGlobalOpenClose } from "@ui/hooks/useGlobalOpenClose"
import { isEqual } from "lodash-es"
import { useCallback, useEffect, useState } from "react"
import { Trans, useTranslation } from "react-i18next"
import { useLocation, useNavigate } from "react-router-dom"
import { BehaviorSubject, distinctUntilChanged } from "rxjs"

import { usePortfolioNavigation } from "../Portfolio/usePortfolioNavigation"
import { useAccountExportModal } from "./AccountExportModal"

const accountToRemove$ = new BehaviorSubject<Account | null>(null)
const [useAccount] = bind(
  accountToRemove$.pipe(distinctUntilChanged<Account | null>(isEqual)),
  null
)

export const useAccountRemoveModal = () => {
  const _account = useAccount()

  const { selectedAccount } = usePortfolioNavigation()
  const { isOpen, open: innerOpen, close } = useGlobalOpenClose("accountRemoveModal")

  const open = useCallback(
    (account?: Account) => {
      accountToRemove$.next(account ?? null)
      innerOpen()
    },
    [innerOpen]
  )

  // biome-ignore lint/correctness/useExhaustiveDependencies: legacy
  useEffect(() => {
    close()
  }, [selectedAccount, close])

  const account = _account ?? selectedAccount

  return {
    account,
    isOpen,
    open,
    close,
  }
}

export const AccountRemoveModal = () => {
  const { t } = useTranslation()
  const { account, close, isOpen } = useAccountRemoveModal()
  const navigate = useNavigate()
  const location = useLocation()

  // Its key is only here and in the file it came from: there are no words to talk about (WA-2).
  const isFromFile = account?.type === "keypair" && !account.mnemonicId
  const { open: openExport } = useAccountExportModal()
  const handleExport = useCallback(() => {
    if (!account) return
    close()
    openExport(account)
  }, [account, close, openExport])

  // persist in state so text doesn't disappear upon deletion
  const [accountName, setAccountName] = useState<string>("")
  useEffect(() => {
    if (account) setAccountName(account.name ?? "")
  }, [account])

  const handleConfirm = useCallback(async () => {
    if (!account) return
    await api.accountForget(account?.address)
    if (window.location.pathname === "/popup.html") navigate("/")
    else navigate(location.pathname) // removes all query params
    close()
  }, [account, close, location.pathname, navigate])

  return (
    <Modal containerId="main" isOpen={isOpen} onDismiss={close}>
      <ModalDialog title={t("Remove account")} onClose={close}>
        <div className="text-body-secondary text-sm">
          <p className="text-sm">
            <Trans
              t={t}
              defaults="Confirm to remove account <Highlight>{{accountName}}</Highlight>."
              components={{ Highlight: <span className="text-body" /> }}
              values={{ accountName }}
            />
          </p>
          {account?.type === "keypair" && account.mnemonicId && (
            <p className="mt-4 text-sm">
              {t("Make sure you have backed up your recovery words before you remove it.")}
            </p>
          )}
          {isFromFile && (
            <div className="mt-4 text-sm" data-testid="remove-file-account">
              <p>
                {t(
                  "This account came from a backup file, so it has no recovery words in this wallet. Once you remove it, that file and its password are the only way to get it back."
                )}
              </p>
              <button type="button" className="mt-4 text-primary" onClick={handleExport}>
                {t("Save a new backup file first")}
              </button>
            </div>
          )}
          <div className="mt-8 grid grid-cols-2 gap-8">
            <Button type="button" onClick={close}>
              {t("Cancel")}
            </Button>
            <Button primary onClick={handleConfirm}>
              {t("Remove")}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </Modal>
  )
}
