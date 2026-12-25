import { useBittensorValidators } from "@ui/state/bittensor"
import { useMemo } from "react"

import type { BondOption } from "./types"
import { useSubnetHotkeys } from "./useSubnetHotkeys"
import { useSubnetValidatorYields } from "./useSubnetValidatorYields"

/** The hotkeys of a subnet: those that hold stake, and those registered without any yet. */
export const useCombinedBittensorValidatorsData = (netuid?: number | null) => {
  const { status, data: validators } = useBittensorValidators()
  const registered = useSubnetHotkeys(netuid)
  // without it the list still works, with no yields
  const yields = useSubnetValidatorYields(netuid)

  const combinedValidatorsData = useMemo(() => {
    if (typeof netuid !== "number") return []

    const options = new Map<string, BondOption>()
    for (const { hotkey, name, label, stakeByNetuid } of validators ?? [])
      if (stakeByNetuid[netuid] > 0n)
        options.set(hotkey, {
          hotkey,
          name: name ?? "",
          label,
          totalStaked: stakeByNetuid[netuid],
        })
    // "0 stake" is a fact only once the stakes were read
    if (status === "success")
      for (const { hotkey, name, label, isSubnetOwner } of registered.data ?? [])
        options.set(hotkey, {
          hotkey,
          name: name ?? "",
          label,
          totalStaked: 0n,
          ...options.get(hotkey),
          isSubnetOwner,
        })
    for (const [hotkey, option] of options)
      options.set(hotkey, { ...option, dailyYield: yields.data?.[hotkey] })
    return [...options.values()]
  }, [netuid, registered.data, status, validators, yields.data])

  return {
    combinedValidatorsData,
    isLoading: status === "loading" || registered.isLoading,
    isError: status === "error" || registered.isError,
  }
}
