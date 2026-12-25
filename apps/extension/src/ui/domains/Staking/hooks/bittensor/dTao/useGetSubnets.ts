import { circulatingSupply } from "@ui/silt/chain/subnetFigures"
import { toBig } from "@ui/silt/chain/units"
import { LIVE } from "@ui/silt/live"
import { useSiltQuery } from "@ui/silt/useSiltQuery"
import type { SubnetSummary } from "./types"

const netuidOf = (key: unknown) => Number(Array.isArray(key) ? key[key.length - 1] : key)

/**
 * Issued, burned and circulating alpha and the emission of every subnet. A subnet with no emission
 * entry mints none. A runtime without AlphaAssets has burned nothing.
 */
export const useGetSubnets = () =>
  useSiltQuery(
    ["subnetSummaries"],
    async ({ client }): Promise<SubnetSummary[]> => {
      const [added, out, emissions, burns] = await Promise.all([
        client.storageMap<boolean>("SubtensorModule", "NetworksAdded"),
        client.storageMap<unknown>("SubtensorModule", "SubnetAlphaOut"),
        client.storageMap<unknown>("SubtensorModule", "SubnetAlphaOutEmission"),
        client.storageMap<unknown>("AlphaAssets", "AlphaBurned").catch(() => []),
      ])
      const alphaOut = new Map(out.map(([k, v]) => [netuidOf(k), toBig(v)]))
      const emission = new Map(emissions.map(([k, v]) => [netuidOf(k), toBig(v)]))
      const burned = new Map(burns.map(([k, v]) => [netuidOf(k), toBig(v)]))
      return added
        .filter(([, on]) => on)
        .map(([k]) => netuidOf(k))
        .map((netuid) => ({
          netuid,
          alphaOut: alphaOut.get(netuid) ?? 0n,
          supply: circulatingSupply(alphaOut.get(netuid) ?? 0n, burned.get(netuid) ?? 0n),
          emission: emission.get(netuid) ?? 0n,
        }))
    },
    { refetchInterval: LIVE.figures }
  )
