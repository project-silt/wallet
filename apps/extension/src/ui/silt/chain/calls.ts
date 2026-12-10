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

// ---- NPoS staking (silt/NPOS.md): nominators are never slashed and unstake at once ----

export type PayeeChoice = "Staked" | "Stash" | { Account: string }

export const bond = (value: bigint, payee: PayeeChoice): SiltCall => ({
  pallet: "Staking",
  name: "bond",
  params: { value, payee },
})

export const bondExtra = (value: bigint): SiltCall => ({
  pallet: "Staking",
  name: "bond_extra",
  params: { max_additional: value },
})

export const unbond = (value: bigint): SiltCall => ({
  pallet: "Staking",
  name: "unbond",
  params: { value },
})

export const withdrawUnbonded = (): SiltCall => ({
  pallet: "Staking",
  name: "withdraw_unbonded",
  params: { num_slashing_spans: 0 },
})

export const nominate = (targets: string[]): SiltCall => ({
  pallet: "Staking",
  name: "nominate",
  params: { targets },
})

export const chill = (): SiltCall => ({ pallet: "Staking", name: "chill", params: {} })

export const setPayee = (payee: PayeeChoice): SiltCall => ({
  pallet: "Staking",
  name: "set_payee",
  params: { payee },
})

export const payoutStakers = (validator: string, era: number, page?: number): SiltCall =>
  page === undefined || page === 0
    ? { pallet: "Staking", name: "payout_stakers", params: { validator_stash: validator, era } }
    : {
        pallet: "Staking",
        name: "payout_stakers_by_page",
        params: { validator_stash: validator, era, page },
      }

// ---- staker auto-buy (silt/NPOS.md 8) ----

/** Up to 8 (subnet, percent) pairs, 100% at most in total. An empty plan turns auto-buy off. */
export const setAutoBuyPlan = (plan: [number, number][]): SiltCall => ({
  pallet: "AutoBuy",
  name: "set_plan",
  params: { plan },
})
