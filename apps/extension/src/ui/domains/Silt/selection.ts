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
  const selected = explicit
    ? available.find((a) => a.address === explicit)
    : params.has("folder")
      ? undefined
      : available[0]
  return { available, selected, classicalAddresses: classicalSiltDestinations(all) }
}

export const siltSection = (area: string, params: URLSearchParams) => {
  const next = new URLSearchParams(params)
  if (area === "overview") next.delete("silt")
  else next.set("silt", area)
  return "/portfolio/tokens" + (next.size ? "?" + next : "")
}
