/** biome-ignore-all lint/a11y/useAnchorContent: legacy */

import type { ProviderType } from "@core/domains/sitesAuthorised/types"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { Spacer } from "@ui/components/Spacer"
import { useAuthorisedSites } from "@ui/state/authorisedSites"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { AuthorizedSite } from "./AuthorisedSite"
import { AuthorisedSitesBatchActions } from "./AuthorisedSiteBatchActions"

const providerType: ProviderType = "polkadot"

export const AuthorisedSites = () => {
  const { t } = useTranslation()
  const sites = useAuthorisedSites()

  const siteIds = useMemo(() => {
    if (!sites) return []
    return Object.keys(sites).filter((id: string) => {
      const site = sites[id]
      switch (providerType) {
        case "polkadot":
          return !!site.addresses
        default:
          return false
      }
    })
  }, [sites])

  const hasPolkadotSites = useMemo(
    () => Object.values(sites).some((site) => !!site.addresses),
    [sites]
  )

  return (
    <>
      <HeaderBlock
        title={t("Connected sites")}
        text={t("Manage the sites that have access to your accounts")}
      />
      <Spacer large />
      {hasPolkadotSites && (
        <div className="mb-8 flex justify-end">
          <AuthorisedSitesBatchActions />
        </div>
      )}
      <div className="flex flex-col gap-4">
        {siteIds.map((id) => (
          <AuthorizedSite key={`${providerType}-${id}`} id={id} provider={providerType} />
        ))}
        {!hasPolkadotSites && (
          <div className="w-full rounded bg-grey-850 p-8 text-body-secondary">
            {t("You haven't connected to any sites yet.")}
          </div>
        )}
      </div>
    </>
  )
}
