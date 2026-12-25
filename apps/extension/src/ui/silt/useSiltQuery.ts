// SPDX-License-Identifier: GPL-3.0-or-later
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useSiltConnection } from "@ui/state/bittensor"
import { keepSame, keepWhileSameKey, RETRY } from "./live"
import type { SiltConnection } from "./streams"

/**
 * One chain read for a screen. Loading until the chain answered; an unreachable node is an error,
 * never an empty answer. `key` must hold everything `read` depends on, without bigints.
 */
export const useSiltQuery = <T>(
  key: unknown[],
  read: (connection: SiltConnection) => Promise<T>,
  {
    enabled = true,
    refetchInterval = false,
    keepPrevious = false,
  }: {
    enabled?: boolean
    refetchInterval?: number | false
    /** a live number: keep showing the last answer while a new one is read, never a gap */
    keepPrevious?: boolean
  } = {}
) => {
  const connection = useSiltConnection()
  const queryKey = [
    "silt",
    connection.status,
    connection.data?.network.id,
    connection.data?.genesis,
    ...key,
  ]
  const query = useQuery({
    queryKey,
    queryFn: () => {
      if (connection.status !== "success")
        throw new Error(connection.error?.message ?? "Not connected to Silt")
      return read(connection.data)
    },
    enabled: enabled && connection.status !== "loading",
    // three tries (2 s, 5 s) before an error, as siltapp; the last answer stays meanwhile
    ...RETRY,
    refetchInterval,
    structuralSharing: keepSame as (old: unknown, next: unknown) => unknown,
    // never a gap while the connection comes back: the same read keeps its last answer (the
    // status in the key is all that changed); keepPrevious also keeps it across other keys
    placeholderData: keepPrevious ? keepPreviousData : keepWhileSameKey(queryKey, [1]),
  })
  return {
    data: query.data,
    error: query.error,
    isError: query.isError,
    isRefetching: query.isRefetching,
    /** for LiveNote: reading again, or the last read failed while an old answer is shown */
    live: {
      refreshing: query.isFetching && query.data !== undefined,
      stale: query.isError && query.data !== undefined,
      retry: () => void query.refetch(),
    },
    isLoading: enabled && query.isPending,
  }
}
