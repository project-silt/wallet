// SPDX-License-Identifier: GPL-3.0-or-later
// Who sees "Seeing 0 SILT?" (Lee, Dec 14): someone who imported recovery words and sees nothing. The
// same words also hold a mining account, and only they know whether they mined. The wallet
// doesn't look that account up, and doesn't say that there is one.
import type { IBalance } from "@talismn/balances"

/** Addresses imported from recovery words the usual way, until the hint is closed. Public only. */
export const IMPORTED_KEY = "siltImported"

export const readImported = async (): Promise<string[]> =>
  ((await chrome.storage.local.get(IMPORTED_KEY))[IMPORTED_KEY] as string[] | undefined) ?? []

export const markImported = async (address: string) =>
  chrome.storage.local.set({ [IMPORTED_KEY]: [...new Set([...(await readImported()), address])] })

export const forgetImported = async () => chrome.storage.local.remove(IMPORTED_KEY)

/**
 * The accounts that hold nothing at all: no SILT, staked or in orders, and no alpha. Only from
 * balances the chain just gave: none while loading, after a failed read, or for one it left out.
 */
export function emptyAddresses(read: {
  status: string
  balances: IBalance[]
  error?: string
}): string[] {
  if (read.status !== "live" || read.error) return []
  const empty = new Map<string, boolean>()
  for (const b of read.balances) {
    const values = "values" in b ? (b.values ?? []) : []
    const isZero =
      b.status === "live" && values.length > 0 && values.every((v) => BigInt(v.amount) === 0n)
    empty.set(b.address, isZero && (empty.get(b.address) ?? true))
  }
  return [...empty].filter(([, isEmpty]) => isEmpty).map(([address]) => address)
}
