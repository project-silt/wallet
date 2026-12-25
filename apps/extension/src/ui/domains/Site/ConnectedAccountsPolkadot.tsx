import type { Account } from "@core/domains/keyring/exports"
import { type FC, Fragment, useCallback } from "react"
import { useTranslation } from "react-i18next"

import { ConnectAccountToggleButtonRow } from "./ConnectAccountToggleButtonRow"

const AccountSeparator = () => <div className="mx-6 h-0.5 bg-grey-800"></div>

export const ConnectedAccountsPolkadot: FC<{
  activeAccounts: Array<[Account, boolean]>
  onUpdateAccounts: (addresses: string[]) => void
}> = ({ activeAccounts, onUpdateAccounts }) => {
  const { t } = useTranslation()

  const displayedAccounts = activeAccounts

  const handleAccountToggle = useCallback(
    (address: string) => {
      const isActive = activeAccounts.find(([acc]) => acc.address === address)?.[1] ?? false
      const otherActive = activeAccounts.filter(([, active]) => active).map(([acc]) => acc.address)
      const newActive = isActive
        ? otherActive?.filter((a) => a !== address)
        : [...otherActive, address]
      onUpdateAccounts(newActive)
    },
    [activeAccounts, onUpdateAccounts]
  )

  const handleDisconnectAllClick = useCallback(() => {
    onUpdateAccounts([])
  }, [onUpdateAccounts])

  const handleConnectAllClick = useCallback(() => {
    onUpdateAccounts(displayedAccounts.map(([a]) => a.address))
  }, [displayedAccounts, onUpdateAccounts])

  return (
    <>
      <div className="mt-6 mb-2 flex w-full items-center justify-end gap-3 overflow-hidden px-8 text-xs">
        <div className="flex items-center gap-2 truncate">
          <button
            type="button"
            className="truncate text-body-secondary hover:text-grey-300"
            onClick={handleDisconnectAllClick}
          >
            {t("Disconnect all")}
          </button>
          <div className="h-5 w-0.5 bg-body-disabled"></div>
          <button
            type="button"
            className="truncate text-body-secondary hover:text-grey-300"
            onClick={handleConnectAllClick}
          >
            {t("Connect all")}
          </button>
        </div>
      </div>
      {displayedAccounts.map(([acc, isConnected], idx) => (
        <Fragment key={acc.address}>
          {!!idx && <AccountSeparator />}
          <ConnectAccountToggleButtonRow
            account={acc}
            checked={isConnected}
            onClick={() => handleAccountToggle(acc.address)}
          />
        </Fragment>
      ))}
    </>
  )
}
