import { useCombinedSubnetData } from "@ui/domains/Staking/hooks/bittensor/dTao/useCombinedSubnetData"
import { marketCap } from "@ui/silt/chain/subnetFigures"
import { useMemo } from "react"

import { raoToTao } from "../../../shared/util"
import { BITTENSOR_NETWORK_ID } from "../../../subnets/constants"

export function useSubnetStats(netuid: number) {
  const {
    subnetData,
    isPriceLoading,
    isPriceError,
    isMarketLoading,
    isMarketError,
    isSubnetsLoading,
    isSubnetsError,
  } = useCombinedSubnetData(BITTENSOR_NETWORK_ID)

  const data = useMemo(() => {
    const subnet = subnetData.find((s) => s.netuid === netuid)
    const tokenPrice = subnet?.price ?? null

    return {
      /** SILT, last trade; null: never traded, or not read (see isPriceError) */
      tokenPrice,
      priceChange24h: subnet?.priceChange24h ?? null,
      /** alpha in circulation at the last price, in SILT, as siltapp */
      marketCap: (() => {
        const cap = subnet?.supply === undefined ? null : marketCap(subnet.supply, subnet.lastPrice)
        return cap === null ? null : raoToTao(cap)
      })(),
      /** alpha in circulation: issued less burned */
      supply: subnet?.supply === undefined ? null : raoToTao(subnet.supply),
      /** SILT */
      volume24h:
        subnet?.volume24h === null || subnet?.volume24h === undefined
          ? null
          : raoToTao(subnet.volume24h),
      /** alpha per block, in grains */
      emission: subnet?.emission,
      symbol: subnet?.symbol ?? "",
    }
  }, [netuid, subnetData])

  return {
    data,
    isLoading: isPriceLoading || isMarketLoading || isSubnetsLoading,
    isPriceError,
    isMarketError,
    isSubnetsError,
  }
}
