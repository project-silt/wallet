import { openWalletTab } from "@common/openWalletTab"
import { classicalSiltDestinations } from "@core/domains/accounts/silt-addresses"
import type { Account } from "@core/domains/keyring/exports"
import { isAddressEqual } from "@talismn/crypto"
import { useAccounts, useAccountsCatalog } from "@ui/state/accounts"
import { useMemo } from "react"
import { useSearchParams } from "react-router-dom"

export const createSiltAccount = () => {
  const baseUrl = chrome.runtime.getURL("onboarding.html")
  return navigator.locks.request("silt-add-account-tab", () =>
    openWalletTab({ url: baseUrl + "#/silt-account?add=1", baseUrl, matchExactRoute: true })
  )
}

export function isSiltAccount(account: Account) {
  if (account.type === "watch-only") return account.silt === true
  return (
    account.type === "keypair" &&
    (account.curve === "silt-ml-dsa-65" || account.curve === "silt-sr25519")
  )
}

export function useSiltSelection() {
  const saved = useAccounts("all-except-contacts")
  const catalog = useAccountsCatalog()
  const [params] = useSearchParams()
  const available = useMemo(() => saved.filter(isSiltAccount), [saved])
  const explicit = params.get("account")
  const folderId = params.get("folder")
  const folder = [...catalog.portfolio, ...catalog.watched].find(
    item => item.type === "folder" && item.id === folderId
  )
  const all = useMemo(() => folder?.type === "folder"
    ? available.filter(account => folder.tree.some(item => isAddressEqual(item.address, account.address)))
    : available, [available, folder])
  const selected = explicit !== null
    ? available.find(account => isAddressEqual(account.address, explicit))
    : folderId === null && available.length === 1 ? available[0] : undefined
  const unavailable = explicit !== null && !selected ? "Account"
    : explicit === null && folderId !== null && !folder ? "Folder" : undefined
  return {
    all, available, selected, unavailable, folderName: folder?.type === "folder" ? folder.name : undefined,
    showAll: !selected && !unavailable && (available.length > 0 || !!folder),
    classicalAddresses: classicalSiltDestinations(saved),
  }
}

export const siltSection = (area: string, params: URLSearchParams) => {
  const next = new URLSearchParams(params)
  if (area === "overview") next.delete("silt")
  else next.set("silt", area)
  return "/portfolio/tokens" + (next.size ? "?" + next : "")
}
