// SPDX-License-Identifier: GPL-3.0-or-later
// Subnet developer mode: the setting, and the chain reads behind Settings → Subnet tools.

import { useQuery } from "@tanstack/react-query"
import { useSettingValue } from "@ui/state/settings"
import type { SiltClient } from "./chain/client"
import { hotkeyEarnings } from "./chain/hotkeyEarnings"
import * as tools from "./chain/subnetTools"
import { useClient } from "./hooks"
import { keepSame, LIVE, RETRY } from "./live"

/** Off unless the user turned it on: an older wallet has no value saved. */
export const useSubnetDeveloperMode = () => useSettingValue("subnetDeveloperMode") === true

function useRead<T>(
  name: string,
  args: unknown[],
  fn: (c: SiltClient) => Promise<T>,
  on = true,
  poll: number = LIVE.figures
) {
  const { data: client } = useClient()
  return useQuery({
    queryKey: ["subnetTools", name, client?.endpoint, ...args],
    enabled: !!client && on,
    queryFn: () => fn(client!),
    refetchInterval: poll,
    ...RETRY,
    structuralSharing: keepSame as (old: unknown, next: unknown) => unknown,
  })
}

export const useOwnedHotkeys = (coldkey?: string) =>
  useRead("owned", [coldkey], (c) => tools.ownedHotkeys(c, coldkey!), !!coldkey)
export const useHotkeyInfo = (hotkey?: string) =>
  useRead("hotkey", [hotkey], (c) => tools.hotkeyInfo(c, hotkey!), !!hotkey)
export const useHotkeyOwner = (hotkey?: string) =>
  useRead("owner", [hotkey], (c) => tools.hotkeyOwner(c, hotkey!), !!hotkey)
export const useTakeLimits = () => useRead("take", [], (c) => tools.takeLimits(c))
export const useNeuronWeights = (netuid: number, hotkey: string) =>
  useRead("weights", [netuid, hotkey], (c) => tools.neuronWeights(c, netuid, hotkey))
export const useSubnetRoles = (netuid?: number) =>
  useRead("roles", [netuid], (c) => tools.subnetRoles(c, netuid!), netuid !== undefined)
export const useHotkeyEarnings = (netuid: number, hotkey: string) =>
  useRead(
    "earnings",
    [netuid, hotkey],
    (c) => hotkeyEarnings(c, netuid, hotkey),
    true,
    // earnings change once a payout: read slowly, the last values kept meanwhile
    LIVE.slow
  )
