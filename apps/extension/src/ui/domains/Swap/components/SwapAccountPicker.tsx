import { isAccountCompatibleWithNetwork } from "@core/domains/accounts/helpers"
import type { Account } from "@core/domains/keyring/exports"
import { getNetworkGenesisHash, type Network } from "@talismn/chaindata-provider"
import { isAddressEqual } from "@talismn/crypto"
import { Modal } from "@ui/components/Modal"
import { ScrollContainer } from "@ui/components/ScrollContainer"
import { SearchInput } from "@ui/components/SearchInput"
import { WizardModalDialog } from "@ui/components/WizardModalDialog"
import { AccountIcon } from "@ui/domains/Account/AccountIcon"
import { Address } from "@ui/domains/Account/Address"
import { SendFundsAccountsList } from "@ui/domains/SendFunds/SendFundsAccountsList"
import { useAccounts } from "@ui/state/accounts"
import { useNetworkById, useToken } from "@ui/state/chaindata"
import { memo, useCallback, useDeferredValue, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

type Props = {
  title: string
  subtitle: string
  allowZeroBalance?: boolean
  tokenId: string | null
  onAccountChange?: (address: string | null) => void
  value?: string | null
}

export const SwapAccountPicker = memo(
  ({ title, subtitle, tokenId, allowZeroBalance = false, onAccountChange, value }: Props) => {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)

    const allAccounts = useAccounts("owned")

    const token = useToken(tokenId ?? undefined)
    const network = useNetworkById(token?.networkId)
    const compatibleAccounts = useMemo(
      () =>
        allAccounts.filter(
          (account) => network && isAccountCompatibleWithNetwork(network, account)
        ),
      [allAccounts, network]
    )

    const selectedAccount = useMemo(() => {
      if (value === null || value === undefined) return
      return compatibleAccounts.find((account) => isAddressEqual(account.address, value))
    }, [compatibleAccounts, value])

    // the name on the chip: from the wallet's own accounts only, whatever the token's network,
    // so "from" and "to" both name the account (Lee, 4.4; W7). Never a name from anywhere else.
    const ownAccount = useMemo(
      () =>
        value ? allAccounts.find((account) => isAddressEqual(account.address, value)) : undefined,
      [allAccounts, value]
    )

    const onSelectAccount = useCallback(
      (address: string | null) => {
        setOpen(false)
        onAccountChange?.(address)
      },
      [onAccountChange]
    )

    return (
      <>
        <button
          type="button"
          className="flex h-[26px] items-center gap-3 rounded-[13px] bg-grey-800 pr-[8px] pl-[5px] transition-colors enabled:hover:bg-grey-700 disabled:opacity-80"
          onClick={() => setOpen(true)}
          disabled={!token || !onAccountChange}
          data-testid="swap-account-chip"
        >
          {selectedAccount || value ? (
            <>
              <AccountIcon
                className="text-[16px]!"
                address={selectedAccount?.address || value || ""}
              />
              <span className="max-w-[100px] truncate text-white text-xs leading-none">
                {ownAccount?.name || <Address address={value || ""} />}
              </span>
            </>
          ) : (
            <span className="whitespace-nowrap px-3 pr-2 text-body-secondary text-xs leading-none">
              {t("Select account")}
            </span>
          )}
        </button>

        <Modal containerId="swap-modal" isOpen={open} onDismiss={() => setOpen(false)}>
          <SwapAccountPickerModalContent
            title={title}
            subtitle={subtitle}
            allowZeroBalance={allowZeroBalance}
            tokenId={tokenId}
            network={network}
            compatibleAccounts={compatibleAccounts}
            selectedAccount={selectedAccount}
            onSelectAccount={onSelectAccount}
            onClose={() => setOpen(false)}
          />
        </Modal>
      </>
    )
  }
)

const SwapAccountPickerModalContent = memo(
  ({
    title,
    subtitle,
    allowZeroBalance,
    tokenId,
    network,
    compatibleAccounts,
    selectedAccount,
    onSelectAccount,
    onClose,
  }: {
    title: string
    subtitle: string
    allowZeroBalance: boolean
    tokenId: string | null
    network: Network | null
    compatibleAccounts: Account[]
    selectedAccount?: Account
    onSelectAccount: (address: string | null) => void
    onClose: () => void
  }) => {
    const [query, setQuery] = useState("")
    const deferredQuery = useDeferredValue(query)

    const filteredAccounts = useMemo(() => {
      const lowerQuery = deferredQuery.trim().toLowerCase()

      return !lowerQuery
        ? compatibleAccounts
        : compatibleAccounts.filter(
            (account) =>
              account.name?.toLowerCase().includes(lowerQuery) ||
              account.address.toLowerCase().includes(lowerQuery)
          )
    }, [compatibleAccounts, deferredQuery])

    return (
      <AccountPickerDialog
        title={title}
        subtitle={subtitle}
        accounts={filteredAccounts}
        selectedAccount={selectedAccount}
        query={query}
        setQuery={setQuery}
        allowZeroBalance={allowZeroBalance}
        onAccountChange={onSelectAccount}
        onClose={onClose}
        tokenId={tokenId}
        network={network}
      />
    )
  }
)

const AccountPickerDialog = memo(
  ({
    title,
    subtitle,
    accounts,
    selectedAccount,
    query,
    setQuery,
    allowZeroBalance,
    onAccountChange,
    onClose,
    tokenId,
    network,
  }: {
    title: string
    subtitle: string
    accounts: Account[]
    selectedAccount?: Account
    query?: string
    setQuery?: (query: string) => void
    allowZeroBalance?: boolean
    onAccountChange?: (address: string | null) => void
    onClose: () => void
    tokenId: string | null
    network: Network | null
  }) => {
    const { t } = useTranslation()

    return (
      <WizardModalDialog
        className="border-none"
        contentClassName="overflow-hidden! p-0! flex flex-col"
        title={title}
        onBackClick={onClose}
      >
        <div className="flex min-h-fit w-full items-center gap-8 px-12 pb-8">
          <div className="font-bold">{subtitle}</div>
          <div className="mx-1 grow overflow-hidden px-1">
            <SearchInput
              initialValue={query}
              onChange={setQuery}
              placeholder={t("Search by account name")}
              autoFocus
            />
          </div>
        </div>
        <ScrollContainer className="scrollable h-full w-full grow overflow-x-hidden border-grey-700 border-t bg-black-secondary">
          <SendFundsAccountsList
            accounts={accounts}
            genesisHash={getNetworkGenesisHash(network)}
            selected={selectedAccount?.address}
            onSelect={onAccountChange}
            tokenId={tokenId ?? undefined}
            showBalances
            showIfEmpty
            allowZeroBalance={allowZeroBalance}
          />
        </ScrollContainer>
      </WizardModalDialog>
    )
  }
)
