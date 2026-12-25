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

/**
 * Hands staked alpha to another account: it stays staked with the same validator, on the same
 * subnet (siltcli `stake transfer`; Silt has no cross-subnet move). Only the wallet's own Send
 * builds it: sites can't ask for it (DAPP_CALLS).
 */
export const transferStake = (
  dest: string,
  hotkey: string,
  netuid: number,
  amount: bigint
): SiltCall => ({
  pallet: "SubtensorModule",
  name: "transfer_stake",
  params: {
    destination_coldkey: dest,
    hotkey,
    origin_netuid: netuid,
    destination_netuid: netuid,
    alpha_amount: amount,
  },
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

// ---- one signature for two steps. chain/describe.ts signs only these batches. ----

const batchAll = (
  rt: { composeCall(p: string, f: string, a: unknown): Uint8Array },
  calls: SiltCall[]
): SiltCall => ({
  pallet: "Utility",
  name: "batch_all",
  params: { calls: calls.map((c) => rt.composeCall(c.pallet, c.name, c.params)) },
})
type Composer = Parameters<typeof batchAll>[0]

export const bondAndNominate = (
  rt: Composer,
  value: bigint,
  payee: PayeeChoice,
  targets: string[]
) => batchAll(rt, [bond(value, payee), nominate(targets)])

export const stopAndUnbond = (rt: Composer, value: bigint) => batchAll(rt, [chill(), unbond(value)])

/** Pay out 1 or 2 rewards at once (describe.ts MAX_PAYOUTS). */
export const payoutMany = (
  rt: Composer,
  rewards: { validator: string; era: number; page: number }[]
): SiltCall => {
  const calls = rewards.map((r) => payoutStakers(r.validator, r.era, r.page))
  return calls.length === 1 ? calls[0] : batchAll(rt, calls)
}
