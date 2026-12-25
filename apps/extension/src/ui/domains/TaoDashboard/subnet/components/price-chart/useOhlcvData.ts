import type { IndexedCandle } from "@ui/domains/TaoDashboard/hooks/useSubnetPriceHistory"
import { useIndexer, useNetwork } from "@ui/silt/hooks"
import { useMemo } from "react"

import type { OhlcvBar, OhlcvResolution } from "./types"

/**
 * Candles from siltapp's indexer, oldest first: up to 500, which is all it keeps per answer, so
 * there are no older pages to load. A candle without a trade is left out.
 */
export function useOhlcvData({
  netuid,
  resolution = "60",
}: {
  netuid: number
  resolution?: OhlcvResolution
}) {
  const network = useNetwork()
  const { data, isLoading, isError } = useIndexer<IndexedCandle[]>(
    `candles/${netuid}?interval=${Number(resolution) * 60}`
  )

  const bars = useMemo(
    (): OhlcvBar[] =>
      (data ?? []).map(({ time, open, high, low, close, volume }) => ({
        time,
        open,
        high,
        low,
        close,
        volume,
      })),
    [data]
  )

  return {
    bars,
    isLoading: !network || isLoading,
    isError: isError || (!!network && !network.indexer),
  }
}
