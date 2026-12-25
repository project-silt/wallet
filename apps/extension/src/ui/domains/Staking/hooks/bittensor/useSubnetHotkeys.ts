// SPDX-License-Identifier: GPL-3.0-or-later
import { validatorNames, validatorText } from "@ui/silt/chain/validatorNames"
import { useSiltQuery } from "@ui/silt/useSiltQuery"

export type SubnetHotkey = {
  hotkey: string
  /** the name its owner set on chain */
  name?: string
  label: string
  isSubnetOwner: boolean
}

/** Every hotkey registered on a subnet, its owner's included, whether or not it holds stake. */
export const useSubnetHotkeys = (netuid?: number | null) =>
  useSiltQuery(
    ["subnetHotkeys", netuid],
    async ({ client }): Promise<SubnetHotkey[]> => {
      const [keys, owner] = await Promise.all([
        client.storageMap<string>("SubtensorModule", "Keys", [netuid]),
        client.storage<string>("SubtensorModule", "SubnetOwnerHotkey", [netuid]),
      ])
      const hotkeys = [
        ...new Set([...(owner ? [String(owner)] : []), ...keys.map(([, h]) => String(h))]),
      ]
      const names = await validatorNames(client, hotkeys, "hotkey").catch(() => undefined)
      return hotkeys.map((hotkey) => ({
        hotkey,
        name: names?.[hotkey]?.name,
        label: validatorText(hotkey, names?.[hotkey]),
        isSubnetOwner: hotkey === owner,
      }))
    },
    { enabled: typeof netuid === "number" }
  )
