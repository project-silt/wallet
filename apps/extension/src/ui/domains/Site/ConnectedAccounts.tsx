import { ALLOWED_ORIGINS, isAllowedOrigin } from "@common/siltDapp"
import type { Account } from "@core/domains/keyring/exports"
import type { AuthorizedSite } from "@core/domains/sitesAuthorised/types"
import { isAddressEqual } from "@talismn/crypto"
import { api } from "@ui/api"
import { notify } from "@ui/components/Notifications"
import { useCurrentSite } from "@ui/hooks/useCurrentSite"
import { useInjectableAccounts } from "@ui/hooks/useInjectableAccounts"
import { useAuthorisedSites } from "@ui/state/authorisedSites"
import { useCurrentTab } from "@ui/state/browser"
import { type FC, useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"

import { ConnectAccountsContainer } from "./ConnectAccountsContainer"
import { ConnectedAccountsPolkadot } from "./ConnectedAccountsPolkadot"
import { ConsoleAccess, useConsoleState } from "./ConsoleAccess"

const isMatch = (acc: Account) => (address: string) => isAddressEqual(acc.address, address)

/** `isNew`: the site isn't connected yet; picking an account connects it (4.5.0, the site bar) */
const SubAccounts: FC<{ site: AuthorizedSite; isNew?: boolean }> = ({ site, isNew }) => {
  const accounts = useInjectableAccounts(site.url, "polkadot")
  const { t } = useTranslation()

  const activeAccounts = useMemo(
    () => accounts.map((acc) => [acc, site.addresses?.some(isMatch(acc))] as [Account, boolean]),
    [accounts, site.addresses]
  )

  const handleUpdateAccounts = useCallback(
    (addresses: string[]) => {
      if (isNew && !addresses.length) return
      const change = isNew
        ? api.dappSiteConnect(site.id, addresses)
        : api.dappSiteAccounts(site.id, addresses)
      return change.catch((e) =>
        notify({
          type: "error",
          title: t("Not changed"),
          subtitle: e instanceof Error ? e.message : String(e),
        })
      )
    },
    [isNew, site.id, t]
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
  const stored = currentSite.id ? authorisedSites[currentSite.id] : undefined
  // not connected yet: a Silt site can be connected from here; any other site can't connect at all
  // Silt Console (4.5.1): connectable only once allowed and running in this tab
  const tabId = useCurrentTab()?.id
  const consoleAccess = useConsoleState(currentSite.url, tabId)
  const canConnect =
    !!currentSite.id && (isAllowedOrigin(currentSite.id) || consoleAccess.state === "ready")
  const site = useMemo<AuthorizedSite | null>(() => {
    if (stored) return stored
    if (!currentSite.id || !canConnect) return null
    const { id } = currentSite
    return { id, origin: id, url: id, addresses: [] }
  }, [stored, canConnect, currentSite])

  if (consoleAccess.state !== "none" && consoleAccess.state !== "ready")
    return (
      <ConsoleAccess
        url={currentSite.url}
        host={currentSite.host}
        tabId={tabId}
        state={consoleAccess.state}
        refresh={consoleAccess.refresh}
      />
    )

  if (currentSite.id && !site)
    return (
      <div className="flex w-full flex-col gap-4 pb-12 text-body-secondary text-xs">
        <div className="my-2">
          <span className="font-bold text-body">{currentSite.host}</span>{" "}
          {t("can't connect to Silt Wallet. Silt Wallet connects only to Silt's own sites:")}
        </div>
        <ul className="flex flex-col gap-2">
          {ALLOWED_ORIGINS.map((o) => (
            <li key={o} className="text-body">
              {new URL(o).host}
            </li>
          ))}
        </ul>
      </div>
    )

  return (
    <div className="flex w-full flex-col gap-6 pb-12">
      <div className="my-2 text-body-secondary text-xs">
        {t("Choose the accounts to connect to")}{" "}
        <span className="font-bold text-body">{currentSite.host}</span>
      </div>
      {site?.addresses && (
        <ConnectAccountsContainer
          label={t("Silt")}
          status={site.addresses.length ? "connected" : "disconnected"}
          connectedAddresses={site.addresses}
          isSingleProvider
          infoText={t("Accounts connected to this site")}
        >
          <SubAccounts site={site} isNew={!stored} />
        </ConnectAccountsContainer>
      )}
    </div>
  )
}
