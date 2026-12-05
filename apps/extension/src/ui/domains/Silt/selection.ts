import { classicalSiltDestinations } from "@core/domains/accounts/silt-addresses"
import type { Account } from "@core/domains/keyring/exports"
import { useAccounts } from "@ui/state/accounts"
import { useSearchParams } from "react-router-dom"

export const createSiltAccount = () =>
  chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html#/silt-account?add=1") })

export function isSiltAccount(account: Account) {
  if (account.type === "watch-only") return account.silt === true
  return (
    account.type === "keypair" &&
    (account.curve === "silt-ml-dsa-65" || account.curve === "silt-sr25519")
  )
}

export function useSiltSelection() {
  const all = useAccounts("all-except-contacts")
  const [params] = useSearchParams()
  const available = all.filter(isSiltAccount)
  const explicit = params.get("account")
  const unfiltered = !params.has("account") && !params.has("folder")
  const showAll = unfiltered && available.length > 0 && all.length > 1
  const selected = explicit
    ? available.find((a) => a.address === explicit)
    : unfiltered && all.length === 1 ? available[0] : undefined
  return { all, available, selected, showAll, isSiltView: !!selected || showAll, classicalAddresses: classicalSiltDestinations(all) }
}

export const siltSection = (area: string, params: URLSearchParams) => {
  const next = new URLSearchParams(params)
  if (area === "overview") next.delete("silt")
  else next.set("silt", area)
  return "/portfolio/tokens" + (next.size ? "?" + next : "")
}
