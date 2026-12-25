// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.1, the popup's side of Silt Console site access (core/domains/dapp/consoleAccess.ts has the
// background's). Only `allowConsole` asks Chrome for access, only from a click, and only for the
// CONSOLE_ORIGINS entry the tab is on (W7 point 1).
import { consoleOriginOf } from "@common/siltDapp"
import {
  CONSOLE_PENDING_KEY,
  type ConsolePending,
  consoleGranted,
  consoleMatch,
} from "@core/domains/dapp/consoleGrant"

export type ConsoleState = "none" | "checking" | "ask" | "reload" | "ready"

/**
 * Call straight from the click handler: Chrome only shows its dialog during a click. The note for
 * the background is written first, without waiting, so the background can reload this tab even if
 * the popup closes while the dialog is up.
 */
export function allowConsole(tabUrl: string | undefined, tabId: number | undefined) {
  const origin = consoleOriginOf(tabUrl)
  if (!origin) return Promise.resolve(false)
  if (typeof tabId === "number") {
    const note: ConsolePending = { tabId, origin, at: Date.now() }
    void chrome.storage.session.set({ [CONSOLE_PENDING_KEY]: note }).catch(() => {})
  }
  return chrome.permissions.request({ origins: [consoleMatch(origin)] })
}

/** Whether the wallet's page script is running in that tab (it is, after a reload once allowed). */
export async function consoleReady(tabId: number | undefined): Promise<boolean> {
  if (typeof tabId !== "number" || !chrome.scripting?.executeScript) return false
  try {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      func: () =>
        !!(globalThis as { injectedWeb3?: Record<string, unknown> }).injectedWeb3?.["silt-wallet"],
    })
    return r?.result === true
  } catch {
    return false
  }
}

/** What the site bar shows for this tab. "none": not a Console site, nothing is asked of Chrome. */
export async function consoleState(
  tabUrl: string | undefined,
  tabId: number | undefined
): Promise<ConsoleState> {
  const origin = consoleOriginOf(tabUrl)
  if (!origin) return "none"
  if (!(await consoleGranted(origin))) return "ask"
  return (await consoleReady(tabId)) ? "ready" : "reload"
}
