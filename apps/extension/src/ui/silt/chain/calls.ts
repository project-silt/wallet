// SPDX-License-Identifier: GPL-3.0-or-later
// The calls Silt Wallet can sign. Each returns the pallet call and a plain-English summary.
import type { SiltCall } from "./tx"

export type Action = { call: SiltCall; title: string; lines: [string, string][]; spendSilt: bigint }

export const transferSilt = (dest: string, value: bigint): SiltCall => ({
  pallet: "Balances",
  name: "transfer_keep_alive",
  params: { dest, value },
})

export const transferAlpha = (dest: string, netuid: number, amount: bigint): SiltCall => ({
  pallet: "SubtensorModule",
  name: "transfer_alpha",
  params: { dest_coldkey: dest, netuid, amount },
})

export const stakeAlpha = (hotkey: string, netuid: number, amount: bigint): SiltCall => ({
  pallet: "SubtensorModule",
  name: "stake_alpha",
  params: { hotkey, netuid, amount },
})

export const unstakeAlpha = (hotkey: string, netuid: number, amount: bigint): SiltCall => ({
  pallet: "SubtensorModule",
  name: "unstake_alpha",
  params: { hotkey, netuid, amount },
})

export const placeOffer = (o: {
  netuid: number
  side: "Buy" | "Sell"
  amount: bigint
  price: { n: number; d: number }
  stakeTo?: string | null
  fromHotkey?: string | null
  rest: boolean
}): SiltCall => ({
  pallet: "OrderBook",
  name: "place_offer",
  params: {
    netuid: o.netuid,
    side: o.side,
    amount: o.amount,
    price: o.price,
    stake_to: o.side === "Buy" ? (o.stakeTo ?? null) : null,
    from_hotkey: o.side === "Sell" ? (o.fromHotkey ?? null) : null,
    on_limit: o.rest ? "Rest" : "Cancel",
  },
})

export const cancelOffer = (offerId: bigint): SiltCall => ({
  pallet: "OrderBook",
  name: "cancel_offer",
  params: { offer_id: offerId },
})
