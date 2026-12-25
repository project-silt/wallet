import type { AuthorizedSiteId, ProviderType } from "@core/domains/sitesAuthorised/types"
import { isAddressEqual } from "@talismn/crypto"
import { api } from "@ui/api"
import { notify } from "@ui/components/Notifications"
import { useAuthorisedSites } from "@ui/state/authorisedSites"
import { useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"

import { useInjectableAccounts } from "./useInjectableAccounts"

const isAddressIn = (addresses: string[]) => (address: string) =>
  addresses.some((addr) => isAddressEqual(address, addr))

const useAuthorisedSiteById = (id: AuthorizedSiteId, type: ProviderType) => {
  const { t } = useTranslation()
  const sites = useAuthorisedSites()

  const injectableAccounts = useInjectableAccounts(sites[id]?.url ?? "", type)
  const availableAddresses = useMemo(
    () => injectableAccounts.map((account) => account.address),
    [injectableAccounts]
  )

  const connected = useMemo(() => {
    return (sites[id]?.addresses ?? []).filter(isAddressIn(availableAddresses))
  }, [sites, id, availableAddresses])

  const handleUpdate = useCallback(
    (accounts: string[]) =>
      api.dappSiteAccounts(id, accounts).catch((e) =>
        notify({
          type: "error",
          title: t("Not changed"),
          subtitle: e instanceof Error ? e.message : String(e),
        })
      ),
    [id, t]
  )

  const toggleOne = useCallback(
    (address: string) =>
      handleUpdate(
        isAddressIn(connected)(address)
          ? connected.filter((a) => !isAddressEqual(a, address))
          : [...connected, address]
      ),
    [connected, handleUpdate]
  )

  const toggleAll = useCallback(
    (on: boolean) => handleUpdate(on ? availableAddresses : []),
    [availableAddresses, handleUpdate]
  )

  const forget = useCallback(() => api.dappRevoke(id), [id])

  /** "Allow developer calls" for this site (4.5.0): the background refuses it with developer mode off */
  const setAdvanced = useCallback(
    (on: boolean) =>
      api.dappSiteAdvanced(id, on).catch((e) =>
        notify({
          type: "error",
          title: t("Not changed"),
          subtitle: e instanceof Error ? e.message : String(e),
        })
      ),
    [id, t]
  )

  return {
    ...sites[id],
    connected,
    availableAddresses,
    setAdvanced,
    toggleOne,
    toggleAll,
    forget,
  }
}

export default useAuthorisedSiteById
