// SPDX-License-Identifier: GPL-3.0-or-later
// How often live numbers are read, and how a read that fails is tried again (Lee, 4.4.3, the same
// as siltapp e125685): the account's own balances stay quick; prices, markets, validators and
// staking figures every 30 s; yields, earnings and other slow figures every minute. A refresh
// keeps the last numbers on screen, and one that brings the same numbers keeps the same object,
// so nothing redraws.

/** How often each kind of live number is read, in ms. */
export const LIVE = {
  /** the account's own balances, positions, offers and locks */
  own: 6_000,
  /** prices, subnets and markets, alpha values in SILT, validators and staking figures */
  figures: 30_000,
  /** yields, earnings, unpaid rewards, price history and registration */
  slow: 60_000,
} as const

export type LiveKind = keyof typeof LIVE

/** Waits before the 2nd and 3rd try: three tries in all before a read counts as failed. */
export const RETRY_DELAYS = [2_000, 5_000] as const

/** For react-query: `retry` and `retryDelay`, as siltapp's reader. */
export const RETRY = {
  retry: RETRY_DELAYS.length,
  retryDelay: (attempt: number) => RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)],
}

/** "Updating…" shows only when a refresh takes longer than this. */
export const UPDATING_AFTER = 1_500

export const UPDATING = "Updating…"
/** siltapp ui.tsx ReadNote, word for word; "Try again" is its button. */
export const STALE = "Couldn’t update just now. These are the last numbers we read."
export const TRY_AGAIN = "Try again"

const text = (v: unknown) =>
  JSON.stringify(v, (_k, x) =>
    typeof x === "bigint" ? `${x}n` : x instanceof Map ? { map: [...x] } : x
  )

/** The same numbers: bigints and Maps compared by value (siltapp reader.ts `same`). */
export const same = (a: unknown, b: unknown) => {
  if (a === b) return true
  if (a == null || b == null) return false
  try {
    return text(a) === text(b)
  } catch {
    return false
  }
}

/** For react-query's `structuralSharing`: equal data keeps the old object, so nothing redraws. */
export const keepSame = <T>(old: T | undefined, next: T): T =>
  old !== undefined && same(old, next) ? old : next

/**
 * For react-query's `placeholderData`: while a new key is read, keep the last answer only when
 * the key differs in nothing but the parts named volatile (say, the connection's status). A
 * different account, subnet or amount never shows another one's numbers.
 */
export const keepWhileSameKey =
  (key: readonly unknown[], volatile: number[]) =>
  <T>(prev: T | undefined, prevQuery?: { queryKey: readonly unknown[] }): T | undefined => {
    if (prev === undefined || !prevQuery) return undefined
    const a = prevQuery.queryKey
    if (a.length !== key.length) return undefined
    for (let i = 0; i < key.length; i++)
      if (!volatile.includes(i) && !same(a[i], key[i])) return undefined
    return prev
  }
