// SPDX-License-Identifier: GPL-3.0-or-later
import type { Standing } from "./chain/recipients"

/** A site asks to pay the staking rewards to nobody from now on (audit WB-11). */
export const rewardsToNobody = (
  pallet: string,
  method: string,
  args: Record<string, unknown> | undefined
): boolean => {
  if (pallet !== "Staking" || (method !== "bond" && method !== "set_payee")) return false
  const payee = args?.payee
  return payee === "None" || (!!payee && typeof payee === "object" && "None" in payee)
}

/**
 * The payee address when a staking call sends rewards to an account outside this wallet
 * (`payee: {Account: x}` on `Staking.bond` or `Staking.set_payee`), else undefined.
 */
export function rewardsElsewhere(
  pallet: string,
  method: string,
  args: Record<string, unknown> | undefined,
  accounts: { address: string; type: string }[],
  core?: { ss58Decode(a: string): Uint8Array; ss58Encode(k: Uint8Array, f?: number): string },
  /** what the review found: an earlier account of the wallet's own may not count as one (WA-1) */
  recipients?: Record<string, Standing>
): string | undefined {
  if (pallet !== "Staking" || (method !== "bond" && method !== "set_payee")) return undefined
  const payee = args?.payee
  if (!payee || typeof payee !== "object" || !("Account" in payee)) return undefined
  const raw = String((payee as { Account: unknown }).Account)
  let target = raw
  try {
    if (core) target = core.ss58Encode(core.ss58Decode(raw), 42)
  } catch {
    return raw
  }
  const mine = accounts.some((a) => a.type === "keypair" && a.address === target)
  return mine && (recipients?.[target] ?? "own") === "own" ? undefined : target
}
