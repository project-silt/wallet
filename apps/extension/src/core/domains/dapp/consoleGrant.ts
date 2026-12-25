// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.1: whether the person has allowed Silt Console on one of its two sites. Read from Chrome each
// time, never remembered: access can be removed in Chrome's own settings at any moment.
import { CONSOLE_ORIGINS, isConsoleOrigin } from "@common/siltDapp"

export const consoleMatch = (origin: string) => `${origin}/*`

/** True only for a CONSOLE_ORIGINS entry whose site access Chrome says is granted now. */
export async function consoleGranted(origin: string): Promise<boolean> {
  if (!isConsoleOrigin(origin) || !globalThis.chrome?.permissions?.contains) return false
  try {
    return await chrome.permissions.contains({ origins: [consoleMatch(origin)] })
  } catch {
    return false
  }
}

/** The Console sites allowed now, in CONSOLE_ORIGINS order; any other granted site is ignored. */
export async function grantedConsoleOrigins(): Promise<string[]> {
  if (!globalThis.chrome?.permissions?.getAll) return []
  const { origins = [] } = await chrome.permissions.getAll()
  return CONSOLE_ORIGINS.filter((o) => origins.includes(consoleMatch(o)))
}

/** Of a permissions event's sites, the Console ones only. */
export const consoleOriginsIn = (p: chrome.permissions.Permissions | undefined): string[] =>
  CONSOLE_ORIGINS.filter((o) => (p?.origins ?? []).includes(consoleMatch(o)))

/** Where the popup notes which tab asked, so the background can reload it once allowed. */
export const CONSOLE_PENDING_KEY = "siltConsolePending"
export type ConsolePending = { tabId: number; origin: string; at: number }
/** A note older than this is ignored: the person has moved on. */
export const CONSOLE_PENDING_MS = 5 * 60_000
