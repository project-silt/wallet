import { fractionToNumber } from "@ui/silt/chain/units"
import { useIndexer, useLastPrices } from "@ui/silt/hooks"
import { useMemo } from "react"

import type { SubnetMarket } from "./types"

/** What siltapp's indexer says about the last 24 h of each order book, by netuid. */
type IndexedMarkets = Record<
  string,
  { change24h: number | null; volume24h: string; last: number | null }
>

/**
 * The last price comes from the chain, the 24 h figures from the indexer. A subnet the indexer
 * doesn't list has never traded.
 */
export const useGetSubnetMarkets = (netuids: number[]) => {
  const prices = useLastPrices(netuids)
  const indexed = useIndexer<IndexedMarkets>("markets")

  const data = useMemo(() => {
    // a failed refresh keeps the last figures on screen (4.4.3, as siltapp)
    const markets = indexed.data
    return new Map(
      netuids.map((netuid): [number, SubnetMarket] => {
        const price = prices.data?.[netuid] ?? null
        const market = markets?.[netuid]
        return [
          netuid,
          {
            price: price ? fractionToNumber(price) : null,
            lastPrice: price,
            priceChange24h:
              price && typeof market?.change24h === "number" ? market.change24h * 100 : null,
            volume24h: markets ? BigInt(market?.volume24h ?? "0") : null,
          },
        ]
      })
    )
  }, [netuids, prices.data, indexed.data])

  return {
    data,
    isPriceLoading: prices.isPending,
    isPriceError: prices.isError && !prices.data,
    isMarketLoading: indexed.isLoading,
    /** also true when the network in use has no indexer */
    isMarketError: (indexed.isError || !indexed.isLoading) && !indexed.data,
  }
}
