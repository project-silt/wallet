// SPDX-License-Identifier: GPL-3.0-or-later
import { signingUnit } from "@ui/silt/chain/units"
import { useSiltConnection } from "@ui/state/bittensor"
import { useEffect, useState } from "react"

import { LEFTOVER_UNREAD, leftoverText, readLeftoverStake, type Unstaking } from "./leftoverStake"

/**
 * The line a review must show when it unstakes, or sells from stake. Read once, when the review
 * opens (give `undefined` before that and for anything else). Don't allow signing while
 * `isLoading`: the line may still come.
 */
export const useLeftoverStake = (unstaking: Unstaking | undefined, symbol: string) => {
  const { status, data: connection } = useSiltConnection()
  const client = connection?.client
  const { address, hotkey, netuid, amount } = unstaking ?? {}
  const key = unstaking && [address, hotkey, netuid, amount, symbol].join(" ")
  const [read, setRead] = useState<{ key: string; text?: string }>()

  useEffect(() => {
    setRead(undefined)
    if (!key || !address || !hotkey || netuid === undefined || amount === undefined) return
    if (!client) {
      if (status === "error") setRead({ key, text: LEFTOVER_UNREAD })
      return
    }
    let live = true
    readLeftoverStake(client, { address, hotkey, netuid, amount }).then(
      (found) =>
        live && setRead({ key, text: found && leftoverText(found, signingUnit(netuid, symbol)) }),
      () => live && setRead({ key, text: LEFTOVER_UNREAD })
    )
    return () => {
      live = false
    }
  }, [key, client, status, address, hotkey, netuid, amount, symbol])

  const current = key !== undefined && read?.key === key ? read : undefined
  return { text: current?.text, isLoading: key !== undefined && !current }
}
