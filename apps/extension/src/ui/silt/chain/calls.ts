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

const ML_DSA65_PUBLIC = 1952
const ML_DSA65_SIGNATURE = 3309
const SIGNATURE_HEAD = 2048

const hexBytes = (text: string, length: number, what: string) => {
  const clean = text.trim().replace(/^0x/i, "")
  if (!/^[0-9a-f]*$/i.test(clean) || clean.length !== length * 2)
    throw new Error(`The ${what} should be ${length} bytes of hex (${length * 2} characters)`)
  return Uint8Array.from(clean.match(/../g) ?? [], (b) => Number.parseInt(b, 16))
}

/** Bond 10 SILT, permanently, for one consensus seat. Key and proof come from the node. */
export const bondSeat = (publicKeyHex: string, popHex: string): SiltCall => {
  const pub = hexBytes(publicKeyHex, ML_DSA65_PUBLIC, "seat public key")
  const pop = hexBytes(popHex, ML_DSA65_SIGNATURE, "proof of possession")
  const hex = (b: Uint8Array) =>
    `0x${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`
  return {
    pallet: "Seats",
    name: "bond_seat",
    params: {
      key: { scheme: 0, public: hex(pub) },
      pop: { head: hex(pop.subarray(0, SIGNATURE_HEAD)), tail: hex(pop.subarray(SIGNATURE_HEAD)) },
    },
  }
}
