// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.1, Silt Console site access (DESIGN-console-451.md, W7-accepted with points 1–6).
//
// The manifest asks for Console's two sites only as optional_host_permissions. The person allows
// one from the popup's site bar (a click, ConsoleAllow.tsx). Then, here:
// - the wallet's two content scripts are registered for exactly the allowed Console sites, the
//   same files, world, timing and frames as the manifest's;
// - the tab that asked is reloaded, so the scripts load there. That tab comes from a note the popup
//   writes before asking (the popup may close while Chrome's dialog is up). If no tab is found,
//   nothing is reloaded and the site bar says "Reload Console to finish".
// - Allowing a site connects no account: Console still asks through enable(), which opens the
//   wallet's connect window, and sees only the accounts the person chooses there.
// When access is removed (Chrome's settings, or Disconnect in the wallet): the scripts go, the
// site's connection goes, and its open connections are closed.
import { log } from "@common/log"
import { isConsoleOrigin } from "@common/siltDapp"

import {
  CONSOLE_PENDING_KEY,
  CONSOLE_PENDING_MS,
  type ConsolePending,
  consoleMatch,
  consoleOriginsIn,
  grantedConsoleOrigins,
} from "./consoleGrant"
import { dappService, revokeSite } from "./service"

export const CONSOLE_SCRIPT_IDS = ["silt-console-bridge", "silt-console-page"]

/** The manifest's two scripts, for the given Console sites only. */
export function consoleScripts(origins: string[]): chrome.scripting.RegisteredContentScript[] {
  const matches = origins.map(consoleMatch)
  const common = { matches, runAt: "document_start", allFrames: false, persistAcrossSessions: true }
  return [
    {
      id: CONSOLE_SCRIPT_IDS[0],
      js: ["content-scripts/silt-bridge.js"],
      world: "ISOLATED",
      ...common,
    },
    { id: CONSOLE_SCRIPT_IDS[1], js: ["content-scripts/silt-page.js"], world: "MAIN", ...common },
  ] as chrome.scripting.RegisteredContentScript[]
}

const sameSet = (a: string[] = [], b: string[] = []) =>
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())

let lastSync: Promise<unknown> = Promise.resolve()

/**
 * Registered scripts = the allowed Console sites, exactly. Runs on every start, on install and
 * update, and on every change of site access. Nothing but the wallet's two Console scripts is
 * ever left registered.
 */
export function syncConsoleScripts(): Promise<void> {
  const run = lastSync.then(async () => {
    const granted = await grantedConsoleOrigins()
    const have = await chrome.scripting.getRegisteredContentScripts()
    const want = granted.length ? consoleScripts(granted) : []
    const fine =
      have.length === want.length &&
      want.every((w) => {
        const h = have.find((x) => x.id === w.id)
        return (
          !!h &&
          sameSet(h.matches, w.matches) &&
          sameSet(h.js, w.js) &&
          (h.world ?? "ISOLATED") === w.world &&
          h.runAt === w.runAt &&
          !h.allFrames
        )
      })
    if (fine) return
    if (have.length) await chrome.scripting.unregisterContentScripts({ ids: have.map((s) => s.id) })
    if (want.length) await chrome.scripting.registerContentScripts(want)
  })
  lastSync = run.catch(() => {})
  return run
}

/** Site access was allowed: register the scripts, then reload the tab that asked, if found. */
export async function onConsoleAdded(p: chrome.permissions.Permissions) {
  const added = consoleOriginsIn(p)
  if (!added.length) return
  await syncConsoleScripts()
  const got = await chrome.storage.session.get(CONSOLE_PENDING_KEY)
  const pending = got?.[CONSOLE_PENDING_KEY] as ConsolePending | undefined
  await chrome.storage.session.remove(CONSOLE_PENDING_KEY)
  if (!pending || !added.includes(pending.origin)) return
  if (Date.now() - pending.at > CONSOLE_PENDING_MS) return
  try {
    // Readable now: the wallet has access to that site.
    const tab = await chrome.tabs.get(pending.tabId)
    if (!tab?.url || new URL(tab.url).origin !== pending.origin) return
    await chrome.tabs.reload(pending.tabId)
  } catch {
    // the tab is gone: the site bar says "Reload Console to finish"
  }
}

/** Site access was removed: the scripts, the site's connection and its open connections go. */
export async function onConsoleRemoved(p: chrome.permissions.Permissions) {
  const removed = consoleOriginsIn(p)
  if (!removed.length) return
  await syncConsoleScripts()
  for (const origin of removed) {
    dappService.dropOrigin(origin)
    await revokeSite(origin)
  }
}

/** Disconnect in the wallet: for Console, the site access goes too. */
export async function removeConsoleAccess(origin: string) {
  if (!isConsoleOrigin(origin) || !chrome.permissions?.remove) return
  await chrome.permissions.remove({ origins: [consoleMatch(origin)] })
}

export function initConsoleAccess() {
  if (!chrome.permissions?.onAdded || !chrome.scripting) return
  const fail = (e: unknown) => log.error("Silt Wallet: Console site access", e)
  chrome.permissions.onAdded.addListener((p) => void onConsoleAdded(p).catch(fail))
  chrome.permissions.onRemoved.addListener((p) => void onConsoleRemoved(p).catch(fail))
  chrome.runtime.onInstalled.addListener(() => void syncConsoleScripts().catch(fail))
  void syncConsoleScripts().catch(fail)
}
