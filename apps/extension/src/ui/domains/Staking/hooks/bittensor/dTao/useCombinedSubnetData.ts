import { isTokenSubDTao, type NetworkId } from "@talismn/chaindata-provider"
import { useSubnetsState, useTokens } from "@ui/state/chaindata"
import { keyBy } from "lodash-es"
import { useMemo } from "react"

import { useTranslation } from "react-i18next"
import type { SubnetData } from "./types"
import { useGetSubnetMarkets } from "./useGetSubnetMarkets"
import { useGetSubnets } from "./useGetSubnets"

export const useCombinedSubnetData = (networkId: NetworkId) => {
  const { t } = useTranslation()
  const allTokens = useTokens({ platform: "polkadot" })
  const { status: listStatus } = useSubnetsState()

  const alphaTokenSubnets = useMemo(
    () =>
      allTokens
        .filter(isTokenSubDTao)
        // exclude dynamic ones, so we get only one for each netuid
        .filter((token) => !token.hotkey && token.networkId === networkId)
        .map((s) => ({
          netuid: s.netuid,
          name: s.subnetName || t("Subnet {{netuid}}", { netuid: s.netuid }),
          symbol: s.symbol,
        })),
    [allTokens, networkId, t]
  )

  const { data: subnets, isLoading: isSubnetsLoading, isError } = useGetSubnets()
  // a failed refresh keeps the last figures on screen (4.4.3, as siltapp)
  const isSubnetsError = isError && !subnets

  const netuids = useMemo(() => alphaTokenSubnets.map((s) => s.netuid), [alphaTokenSubnets])
  const markets = useGetSubnetMarkets(netuids)

  const subnetsMap = useMemo(() => keyBy(subnets ?? [], (subnet) => subnet.netuid), [subnets])

  const subnetData = useMemo(() => {
    return alphaTokenSubnets
      .map(
        (tokenSubnet): SubnetData => ({
          ...tokenSubnet,
          ...markets.data.get(tokenSubnet.netuid),
          ...(isSubnetsError ? {} : subnetsMap[tokenSubnet.netuid]),
        })
      )
      .sort((a, b) => a.netuid - b.netuid)
  }, [alphaTokenSubnets, markets.data, subnetsMap, isSubnetsError])

  return {
    subnetData,
    /** the list of subnets itself */
    isListLoading: listStatus === "loading",
    isListError: listStatus === "error" && !subnetData.length,
    isSubnetsLoading,
    isSubnetsError,
    isPriceLoading: markets.isPriceLoading,
    isPriceError: markets.isPriceError,
    isMarketLoading: markets.isMarketLoading,
    isMarketError: markets.isMarketError,
  }
}
