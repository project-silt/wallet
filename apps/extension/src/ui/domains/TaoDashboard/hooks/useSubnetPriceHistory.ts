// SPDX-License-Identifier: GPL-3.0-or-later
import { type UseQueryResult, useQueries } from "@tanstack/react-query"
import { useIndexer, useNetwork } from "@ui/silt/hooks"
import { LIVE } from "@ui/silt/live"
import { useMemo } from "react"
import type { TimePeriod } from "../shared/types"

/** One candle from siltapp's indexer. Candles with no trade are left out. */
export type IndexedCandle = {
  /** start, in unix seconds */
  time: number
  open: number
  high: number
  low: number
  close: number
  /** SILT */
  volume: number
}

const INTERVAL = 14_400
const DAY = 86_400
const DAYS: Record<TimePeriod, number> = { "1d": 1, "1w": 7, "1m": 30 }

const changeSince = (candles: IndexedCandle[], since: number) => {
  // The price when the period began: the last trade before it. Without one, the subnet has no
  // price that old and the change is unknown.
  const before = candles.filter((c) => c.time + INTERVAL <= since).at(-1)
  const last = candles.at(-1)
  return before && last && before.close ? (last.close / before.close - 1) * 100 : null
}

/** Price change and volume over a period, and the 7 day line, from 4 h candles. */
export const summarizeCandles = (candles: IndexedCandle[], period: TimePeriod, now: number) => {
  const since = now - DAYS[period] * DAY
  return {
    priceChange: changeSince(candles, since),
    volume: candles.filter((c) => c.time + INTERVAL > since).reduce((sum, c) => sum + c.volume, 0),
    closes7d: candles.filter((c) => c.time + INTERVAL > now - 7 * DAY).map((c) => c.close),
  }
}

const pickResults = (results: UseQueryResult<IndexedCandle[]>[]) =>
  results.map(({ data, isPending, isError }) => ({ data, isPending, isError }))

/**
 * The candles of many subnets. They change slowly, so they are read every five minutes, once the
 * indexer has shown it follows the wallet's chain (useIndexer refuses another one).
 */
export const useSubnetPriceHistory = (netuids: number[], period: TimePeriod) => {
  const network = useNetwork()
  const status = useIndexer<{ time: number }>("status")
  const ready = !!network?.indexer && !!status.data && !status.isError

  // same reference while nothing changed
  const queries = useQueries({
    combine: pickResults,
    queries: netuids.map((netuid) => ({
      queryKey: ["indexer", network?.indexer, "candles", netuid, INTERVAL],
      enabled: ready,
      staleTime: 300_000,
      refetchInterval: LIVE.slow,
      queryFn: async (): Promise<IndexedCandle[]> => {
        const res = await fetch(`${network?.indexer}/v1/candles/${netuid}?interval=${INTERVAL}`)
        if (!res.ok) throw new Error(`Siltapp's indexer answered ${res.status}`)
        return res.json()
      },
    })),
  })

  // the indexer's own clock: the chain time of its newest block
  const now = status.data ? Math.floor(status.data.time / 1000) : undefined
  const isLoading = !status.isError && (!network || (!!network.indexer && !now))
  const isError = status.isError || (!!network && !network.indexer)

  return useMemo(
    () =>
      new Map(
        netuids.map((netuid, i) => {
          const query = queries[i]
          const data = query?.isError ? undefined : query?.data
          return [
            netuid,
            {
              ...(data && now && !isError ? summarizeCandles(data, period, now) : undefined),
              isLoading: isLoading || (ready && !!query?.isPending),
              isError: isError || !!query?.isError,
            },
          ] as const
        })
      ),
    [netuids, period, now, isLoading, isError, ready, queries]
  )
}
