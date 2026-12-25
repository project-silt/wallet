import { isAccountCompatibleWithNetwork } from "@core/domains/accounts/helpers"
import { isAccountOwned } from "@core/domains/keyring/exports"
import { getNetworkGenesisHash } from "@talismn/chaindata-provider"
import { isAddressEqual } from "@talismn/crypto"
import { EyeIcon, UserIcon, XOctagonIcon } from "@talismn/icons"
import { useSendFundsWizard } from "@ui/apps/popup/pages/SendFunds/context"
import { ScrollContainer } from "@ui/components/ScrollContainer"
import { SearchInput } from "@ui/components/SearchInput"
import { AddressError, convertedText } from "@ui/silt/chain/recipients"
import { parseAddress } from "@ui/silt/parseAddress"
import { useAccounts } from "@ui/state/accounts"
import { useNetworkById, useToken } from "@ui/state/chaindata"
import { SiltMonoIcon } from "@ui/theme/logos"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { SendFundsAccountsList } from "./SendFundsAccountsList"

const AddressFormatError = ({ message }: { message: string }) => {
  const { t } = useTranslation()
  return (
    <div className="flex h-min-h-full w-full flex-col items-center gap-4 px-12 py-7 align-center">
      <XOctagonIcon className="text-brand-orange text-lg" />
      <span className="text-body">{t("Check this address")}</span>
      <p className="mt-4 text-center text-body-secondary">{message}</p>
    </div>
  )
}

export const SendFundsRecipientPicker = () => {
  const { t } = useTranslation()
  const { from, to, set, tokenId } = useSendFundsWizard()
  const [search, setSearch] = useState("")
  const token = useToken(tokenId)
  const network = useNetworkById(token?.networkId)

  // includes contacts
  const allAccounts = useAccounts("all")

  // consider only accounts that are compatible with the token's network
  const compatibleRecipients = useMemo(() => {
    if (!network) return []
    return allAccounts.filter(
      (account) =>
        isAccountCompatibleWithNetwork(network, account) &&
        !isAddressEqual(account.address, from ?? "")
    )
  }, [allAccounts, from, network])

  // resolve search
  const matchingAccounts = useMemo(() => {
    const lowerSearch = search.trim().toLowerCase()
    if (!lowerSearch) return compatibleRecipients

    return compatibleRecipients.filter(
      (account) =>
        account.name?.toLowerCase().includes(lowerSearch) ||
        account.address.toLowerCase().includes(lowerSearch)
    )
  }, [compatibleRecipients, search])

  // group results by category
  const [ownedAccounts, watchedAccounts, contacts] = useMemo(() => {
    return [
      matchingAccounts.filter(isAccountOwned),
      matchingAccounts.filter((a) => a.type === "watch-only"),
      matchingAccounts.filter((a) => a.type === "contact"),
    ]
  }, [matchingAccounts])

  // the wallet's own address check reads 5… and pasted silt_ addresses and says what is wrong
  const [newAddress, setNewAddress] = useState<{
    address: string
    converted?: boolean
    error?: string
  } | null>(null)
  // if we have a result in wallet accounts, then address is the one of our accounts
  // => no need to add an entry
  const hasMatch = !!matchingAccounts.length
  useEffect(() => {
    setNewAddress(null)
    const text = search.trim()
    if (!text || hasMatch) return
    let cancelled = false
    parseAddress(text).then(
      ({ account, converted }) => {
        if (cancelled) return
        setNewAddress(
          isAddressEqual(account, from ?? "")
            ? { address: account, error: t("This is the account you are sending from.") }
            : { address: account, converted }
        )
      },
      (err) => {
        // a half-typed address or a name being searched isn't an error yet
        const isPartial = err instanceof AddressError && err.code === "not-silt" && text.length < 46
        if (!cancelled && !isPartial) setNewAddress({ address: "", error: (err as Error).message })
      }
    )
    return () => {
      cancelled = true
    }
  }, [from, hasMatch, search, t])

  const handleSelect = useCallback(
    (address: string) => {
      set("to", address, true)
    },
    [set]
  )

  const handleSubmitSearch = useCallback(() => {
    if (newAddress && !newAddress.error) handleSelect(newAddress.address)
  }, [handleSelect, newAddress])

  return (
    <div className="flex h-full min-h-full w-full flex-col overflow-hidden">
      <div className="flex min-h-fit w-full items-center gap-8 px-12 pb-8">
        <div className="font-bold">{t("To")}</div>
        <div className="mx-1 grow overflow-hidden px-1">
          <SearchInput
            onSubmit={handleSubmitSearch}
            autoFocus
            onChange={setSearch}
            placeholder={t("Enter address")}
          />
        </div>
      </div>
      <ScrollContainer className="scrollable h-full w-full grow overflow-x-hidden border-grey-700 border-t bg-black-secondary">
        {newAddress?.error ? (
          <AddressFormatError message={newAddress.error} />
        ) : (
          <>
            {newAddress?.converted && (
              <div
                data-testid="address-converted"
                className="break-all px-12 pt-8 text-body-secondary text-sm"
              >
                {convertedText(newAddress.address)}
              </div>
            )}
            {newAddress && (
              <SendFundsAccountsList
                allowZeroBalance
                accounts={[newAddress]}
                noFormat // preserve user input chain format
                selected={to}
                onSelect={handleSelect}
              />
            )}
            <SendFundsAccountsList
              allowZeroBalance
              accounts={contacts}
              genesisHash={getNetworkGenesisHash(network)}
              selected={to}
              onSelect={handleSelect}
              header={
                <>
                  <UserIcon className="mr-2 inline align-text-top" />
                  <span>{t("Contacts")}</span>
                </>
              }
            />
            <SendFundsAccountsList
              allowZeroBalance
              accounts={ownedAccounts}
              genesisHash={getNetworkGenesisHash(network)}
              selected={to}
              onSelect={handleSelect}
              header={
                <>
                  <SiltMonoIcon className="mr-2 inline-block align-text-top" />
                  {t("My accounts")}
                </>
              }
              showBalances
              tokenId={tokenId}
            />
            <SendFundsAccountsList
              allowZeroBalance
              accounts={watchedAccounts}
              genesisHash={getNetworkGenesisHash(network)}
              selected={to}
              onSelect={handleSelect}
              header={
                <>
                  <EyeIcon className="mr-2 inline-block align-text-top" />
                  {t("Followed only")}
                </>
              }
              showBalances
              tokenId={tokenId}
            />
          </>
        )}
      </ScrollContainer>
    </div>
  )
}
