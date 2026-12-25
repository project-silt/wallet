import { toBig } from "@ui/silt/chain/units"
import { LIVE } from "@ui/silt/live"
import { useSiltQuery } from "@ui/silt/useSiltQuery"

/**
 * Alpha the chain keeps staked for this account on this subnet, in grains. A subnet owner's share
 * is locked as it is earned, so part of a position can't be unstaked.
 */
export const useGetBittensorColdkeyLock = ({
  address,
  netuid,
}: {
  address: string | null | undefined
  netuid: number | null | undefined
}) =>
  useSiltQuery(
    ["coldkeyLock", address, netuid],
    async ({ client }) => {
      const lock = await client.runtimeApi<{ locked_mass: unknown } | null>(
        "StakeInfoRuntimeApi",
        "get_coldkey_lock",
        [address, netuid]
      )
      // null is the chain's "no lock"; anything else must hold one
      if (lock === null) return 0n
      return toBig(lock?.locked_mass)
    },
    { enabled: !!address && typeof netuid === "number", refetchInterval: LIVE.own }
  )
