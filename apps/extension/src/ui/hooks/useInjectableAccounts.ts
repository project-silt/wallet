import { isAccountInTypes } from "@core/domains/keyring/exports"
import type { ProviderType } from "@core/domains/sitesAuthorised/types"
import { useAccounts } from "@ui/state/accounts"
import { useSettingValue } from "@ui/state/settings"
import { useMemo } from "react"

export const useInjectableAccounts = (_siteUrl: string, _provider: ProviderType) => {
  const isDevMode = useSettingValue("developerMode")
  const accounts = useAccounts()

  return useMemo(() => {
    if (isDevMode) return accounts
    return accounts.filter((account) => !isAccountInTypes(account, ["contact", "watch-only"]))
  }, [isDevMode, accounts])
}
