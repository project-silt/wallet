import type { Account } from "@core/domains/keyring/exports"
import type { AuthorizedSite } from "@core/domains/sitesAuthorised/types"
import { isAddressEqual } from "@talismn/crypto"
import { api } from "@ui/api"
import { notify } from "@ui/components/Notifications"
import { useCurrentSite } from "@ui/hooks/useCurrentSite"
import { useInjectableAccounts } from "@ui/hooks/useInjectableAccounts"
import { useAuthorisedSites } from "@ui/state/authorisedSites"
import { type FC, useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"

import { ConnectAccountsContainer } from "./ConnectAccountsContainer"
import { ConnectedAccountsPolkadot } from "./ConnectedAccountsPolkadot"

const isMatch = (acc: Account) => (address: string) => isAddressEqual(acc.address, address)

const SubAccounts: FC<{ site: AuthorizedSite }> = ({ site }) => {
  const accounts = useInjectableAccounts(site.url, "polkadot")
  const { t } = useTranslation()

  const activeAccounts = useMemo(
    () => accounts.map((acc) => [acc, site.addresses?.some(isMatch(acc))] as [Account, boolean]),
    [accounts, site.addresses]
  )

  const handleUpdateAccounts = useCallback(
    (addresses: string[]) =>
      api.dappSiteAccounts(site.id, addresses).catch((e) =>
        notify({
          type: "error",
          title: t("Not changed"),
          subtitle: e instanceof Error ? e.message : String(e),
        })
      ),
    [site.id, t]
  )

  return (
    <ConnectedAccountsPolkadot
      activeAccounts={activeAccounts}
      onUpdateAccounts={handleUpdateAccounts}
    />
  )
}

export const ConnectedAccounts: FC = () => {
  const { t } = useTranslation()

  const currentSite = useCurrentSite()
  const authorisedSites = useAuthorisedSites()
  const site = useMemo(
    () => (currentSite?.id ? authorisedSites[currentSite?.id] : null),
    [authorisedSites, currentSite?.id]
  )

  return (
    <div className="flex w-full flex-col gap-6 pb-12">
      <div className="my-2 text-body-secondary text-xs">
        {t("Choose the accounts to connect to")}{" "}
        <span className="font-bold text-body">{site?.id}</span>
      </div>
      {site?.addresses && (
        <ConnectAccountsContainer
          label={t("Silt")}
          status={site.addresses.length ? "connected" : "disconnected"}
          connectedAddresses={site.addresses}
          isSingleProvider
          infoText={t("Accounts connected to this site")}
        >
          <SubAccounts site={site} />
        </ConnectAccountsContainer>
      )}
    </div>
  )
}
