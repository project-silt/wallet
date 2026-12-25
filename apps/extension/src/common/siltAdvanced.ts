// SPDX-License-Identifier: GPL-3.0-or-later
// Developer calls (4.5.0): on the Silt testnet only, a site the person has allowed may ask for a
// call that has no screen of its own. The wallet decides by its own network's genesis and its own
// copy of the chain's types, never by what the page says (DEVELOPER-SPEC, W7 DEV-1, diff 03).
// This file is the policy: which calls, and which arguments, are never signed this way.
import { type DappCall, SITE_PAYEE_TEXT, sitePayeeAllowed } from "./siltDapp"

/** The Silt testnet: the only chain developer calls are signed on. */
export const TESTNET_GENESIS = "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534"

export const ADVANCED_NOT_ALLOWED = "Silt Wallet doesn't sign developer calls for this site here."

/** Pallets whose calls may be asked for; anything else (and any pallet an upgrade adds) is not. */
const PALLETS = new Set(["SubtensorModule", "Staking", "OrderBook", "Commitments", "Session"])
/** Single calls allowed outside those pallets. The Utility batches carry calls, one level deep. */
const EXTRA = new Set(["System.remark", "System.remark_with_event"])
const WRAPPERS = new Set(["Utility.batch", "Utility.batch_all"])

/**
 * Never by a site, inside the allowed pallets: calls that lose the account or its value, act for
 * another account, lock funds, change keys or deposits, are root-only, or carry an encrypted
 * payload. Also every `sudo_*` and `force_*` (below).
 */
const DENIED = new Set([
  // the coldkey and hotkey swap family
  "SubtensorModule.swap_hotkey",
  "SubtensorModule.swap_hotkey_v2",
  "SubtensorModule.swap_coldkey",
  "SubtensorModule.schedule_swap_coldkey",
  "SubtensorModule.announce_coldkey_swap",
  "SubtensorModule.announce_coldkey_swap_v2",
  "SubtensorModule.swap_coldkey_announced",
  "SubtensorModule.dispute_coldkey_swap",
  "SubtensorModule.reset_coldkey_swap",
  "SubtensorModule.reset_coldkey_swap_keep_locked",
  "SubtensorModule.clear_coldkey_swap_announcement",
  "SubtensorModule.release_own_coldkey_swap_destination_reservation",
  // value leaves the account or is destroyed
  "SubtensorModule.transfer_stake",
  "SubtensorModule.transfer_stake_and_hotkey",
  "SubtensorModule.transfer_alpha",
  "SubtensorModule.burn_alpha",
  "SubtensorModule.recycle_alpha",
  "SubtensorModule.release_hotkey_ownership",
  "SubtensorModule.disassociate_hotkey",
  // locks
  "SubtensorModule.lock_stake",
  "SubtensorModule.move_lock",
  "SubtensorModule.set_perpetual_lock",
  // acting for another account, or for a hotkey chosen elsewhere (denied until answered)
  "SubtensorModule.set_coldkey_auto_stake_hotkey",
  "SubtensorModule.try_associate_hotkey",
  "SubtensorModule.set_mech_weight_delegate",
  "SubtensorModule.set_mechanism_weights_for",
  "SubtensorModule.commit_mechanism_weights_for",
  "SubtensorModule.reveal_mechanism_weights_for",
  "SubtensorModule.commit_timelocked_mechanism_weights_for",
  // encrypted payloads
  "SubtensorModule.commit_timelocked_weights",
  "SubtensorModule.commit_timelocked_mechanism_weights",
  "SubtensorModule.commit_crv3_mechanism_weights",
  // root or chain settings
  "SubtensorModule.set_tempo",
  "SubtensorModule.set_activity_cutoff_factor",
  "SubtensorModule.trigger_epoch",
  "SubtensorModule.enable_voting_power_tracking",
  "SubtensorModule.disable_voting_power_tracking",
  "SubtensorModule.set_pending_childkey_cooldown",
  "Staking.set_controller",
  "Staking.update_payee",
  "Staking.chill_other",
  "Staking.set_validator_count",
  "Staking.increase_validator_count",
  "Staking.scale_validator_count",
  "Staking.set_invulnerables",
  "Staking.cancel_deferred_slash",
  "Staking.reap_stash",
  "Staking.set_staking_configs",
  "Staking.set_min_commission",
  "Staking.deprecate_controller_batch",
  "Staking.restore_ledger",
  "Staking.migrate_currency",
  "Staking.manual_slash",
  "Commitments.set_max_space",
  "Commitments.set_commitment_to",
])

type Field = { name?: string | null; type: number; typeName?: string | null }
type PortableType = {
  path?: string[]
  def: {
    composite?: { fields: Field[] }
    variant?: { variants: { name: string; index: number; fields?: Field[] }[] }
    sequence?: { type: number }
    array?: { type: number }
    tuple?: number[]
    compact?: { type: number }
  }
}
const OPAQUE = /opaque|encrypt|cipher|wrapperkeep/i

/** What an argument's type holds: another call, or bytes the wallet can't read. */
function contents(types: Map<number, PortableType>, callId: number, root: Field) {
  const found = { call: false, opaque: OPAQUE.test(root.typeName ?? "") }
  const seen = new Set<number>()
  const walk = (id: number) => {
    if (seen.has(id)) return
    seen.add(id)
    if (id === callId) {
      found.call = true
      return
    }
    const t = types.get(id)
    if (!t) return
    if (OPAQUE.test((t.path ?? []).join("::"))) found.opaque = true
    const d = t.def
    for (const f of d.composite?.fields ?? []) {
      if (OPAQUE.test(f.typeName ?? "")) found.opaque = true
      walk(f.type)
    }
    for (const v of d.variant?.variants ?? [])
      for (const f of v.fields ?? []) {
        if (OPAQUE.test(f.typeName ?? "")) found.opaque = true
        walk(f.type)
      }
    if (d.sequence) walk(d.sequence.type)
    if (d.array) walk(d.array.type)
    if (d.compact) walk(d.compact.type)
    for (const x of d.tuple ?? []) walk(x)
  }
  walk(root.type)
  return found
}

/** A call in the page form, `{pallet, method, args}` with an object for `args`. */
export const isCall = (c: unknown): c is DappCall =>
  !!c &&
  typeof c === "object" &&
  typeof (c as DappCall).pallet === "string" &&
  typeof (c as DappCall).method === "string" &&
  !!(c as DappCall).args &&
  typeof (c as DappCall).args === "object" &&
  !Array.isArray((c as DappCall).args)

/**
 * Why the wallet won't sign this developer call, or null if it may be shown for review. Read
 * against the chain's own types (`registryJson` from the runtime the wallet is connected to).
 * `depth` 1 is a call inside a batch: it may not carry calls of its own.
 */
export function advancedRefusal(registryJson: string, call: unknown, depth = 0): string | null {
  if (!isCall(call)) return "The site's call isn't in the form Silt Wallet reads."
  const name = `${call.pallet}.${call.method}`
  const parsed = JSON.parse(registryJson) as { types: { id: number; type: PortableType }[] }
  const types = new Map(parsed.types.map((t) => [t.id, t.type]))
  const rc = parsed.types.filter((t) => t.type.path?.at(-1) === "RuntimeCall")
  if (rc.length !== 1) return "Silt Wallet can't read this chain's calls."
  const pallet = rc[0].type.def.variant?.variants.find((v) => v.name === call.pallet)
  const inner = pallet?.fields?.length === 1 ? types.get(pallet.fields[0].type) : undefined
  const fn = inner?.def.variant?.variants.find((v) => v.name === call.method)
  if (!fn) return `This chain has no ${name}.`

  const wrapper = WRAPPERS.has(name)
  if (!(PALLETS.has(call.pallet) || EXTRA.has(name) || wrapper))
    return `Silt Wallet doesn't sign ${call.pallet} calls for websites.`
  if (DENIED.has(name) || /^(sudo_|force_)/.test(call.method))
    return `Silt Wallet doesn't sign ${name} for websites.`

  for (const f of fn.fields ?? []) {
    const has = contents(types, rc[0].id, f)
    if (has.opaque)
      return `${name} carries data Silt Wallet can't read (${f.name ?? "an argument"}), so it isn't signed.`
    if (has.call && !wrapper) return `${name} carries another call, so it isn't signed.`
  }

  if (wrapper) {
    if (depth > 0) return "A call inside a batch can't carry calls of its own."
    const calls = (call.args as { calls?: unknown }).calls
    if (!Array.isArray(calls) || !calls.length) return "The batch has no calls."
    for (const c of calls) {
      const why = advancedRefusal(registryJson, c, depth + 1)
      if (why) return why
    }
  }
  if (
    call.pallet === "Staking" &&
    (call.method === "set_payee" || call.method === "bond") &&
    !sitePayeeAllowed((call.args as { payee?: unknown }).payee)
  )
    return SITE_PAYEE_TEXT
  return null
}
