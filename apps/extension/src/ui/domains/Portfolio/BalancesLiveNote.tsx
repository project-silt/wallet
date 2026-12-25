// SPDX-License-Identifier: GPL-3.0-or-later
import { LiveNote } from "@ui/silt/LiveNote"
import { useBalancesLive } from "@ui/state/balances"
import type { FC } from "react"

/** Under the balances: "Updating…" for a slow read, or the last numbers kept after a failed one. */
export const BalancesLiveNote: FC<{ className?: string }> = ({ className }) => (
  <LiveNote read={useBalancesLive()} className={className} />
)
