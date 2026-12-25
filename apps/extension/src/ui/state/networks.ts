import { bind } from "@react-rxjs/core"
import type { Network, NetworkId } from "@talismn/chaindata-provider"
import { fromPairs, groupBy, toPairs } from "lodash-es"
import { combineLatest, map, of } from "rxjs"

import { getNetworks$ } from "./chaindata"
import { t$ } from "./i18n"

const [useNetworkDisplayTypesMapById, networkDisplayTypesMapById$] = bind(
  combineLatest([getNetworks$(), t$]).pipe(
    map(
      ([networks, t]): Record<NetworkId, string | null> =>
        fromPairs(networks.map((network) => [network.id, t("Polkadot-SDK Blockchain")]))
    )
  )
)

const [useNetworkDisplayType, _networkDisplayType$] = bind(
  (networkId: NetworkId | null | undefined) => {
    if (!networkId) return of(null)
    return networkDisplayTypesMapById$.pipe(map((map) => map[networkId] ?? null))
  }
)

const getNetworksWithDuplicateNames = (networks: Network[]) => {
  const networksGroupedByName = groupBy(networks, (network) => network.name.trim().toLowerCase())
  return toPairs(networksGroupedByName)
    .filter(([, entries]) => entries.length > 1)
    .flatMap(([, entries]) => entries.map((network) => network.id))
}

export const [useNetworkDisplayNamesMapById, networkDisplayNamesMapById$] = bind(
  combineLatest([getNetworks$(), networkDisplayTypesMapById$]).pipe(
    map(([networks, networksTypesById]): Record<NetworkId, string | null> => {
      const networksWithDuplicateNames = getNetworksWithDuplicateNames(networks)

      return fromPairs(
        networks.map((network) => {
          const name = networksWithDuplicateNames.includes(network.id)
            ? `${network.name} (${networksTypesById[network.id]})`
            : network.name
          return [network.id, name]
        })
      )
    })
  )
)

const [useNetworkDisplayName, _networkDisplayName$] = bind(
  (networkId: NetworkId | null | undefined) => {
    if (!networkId) return of(null)
    return networkDisplayNamesMapById$.pipe(map((map) => map[networkId] ?? null))
  }
)

export { useNetworkDisplayName, useNetworkDisplayType, useNetworkDisplayTypesMapById }
