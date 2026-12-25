// SPDX-License-Identifier: GPL-3.0-or-later
// Silt Wallet background service worker. Derived from Talisman Wallet v3.7.1.
import { PORT_EXTENSION } from "@common/constants"
import { log } from "@common/log"
import { DAPP_PORT } from "@common/siltDapp"
import { assert } from "@polkadot/util"
import { cryptoWaitReady } from "@polkadot/util-crypto"
import { passwordStore } from "./domains/app/store.password"
import { sessionStore } from "./domains/app/store.session"
import { settingsStore } from "./domains/app/store.settings"
import { DEFAULT_THEME, THEMES, type Theme } from "./domains/app/theme"
import { initConsoleAccess } from "./domains/dapp/consoleAccess"
import { dappService } from "./domains/dapp/service"
import talismanHandler from "./handlers"
import { setWalletReady } from "./libs/isWalletReady"

// Mnemonic and vault helpers still use @polkadot/util-crypto, whose WASM loads asynchronously.
const cryptoReady = (async (): Promise<void> => {
  const ok = await cryptoWaitReady()
  if (!ok) throw new Error("Unable to initialize @polkadot/util-crypto WASM")
})().catch((err) => {
  log.error("Failed to initialize crypto WASM", err)
  throw err
})

const actionApi = chrome.action ?? chrome.browserAction
actionApi?.setBadgeBackgroundColor?.({ color: "#d90000" })

// The toolbar icon in the theme's colours (scripts/silt-icons.mjs). setIcon needs no permission.
const TOOLBAR_ICONS: Record<Theme, Record<string, string>> = {
  estuary: {
    16: "/favicon16x16-prod.png",
    24: "/favicon24x24-prod.png",
    32: "/favicon32x32-prod.png",
  },
  opal: { 16: "/icons/opal-16.png", 24: "/icons/opal-24.png", 32: "/icons/opal-32.png" },
  lagoon: { 16: "/icons/lagoon-16.png", 24: "/icons/lagoon-24.png", 32: "/icons/lagoon-32.png" },
}
let toolbarTheme: Theme | undefined
settingsStore.observable.subscribe(({ theme }) => {
  const shown = THEMES.includes(theme) ? theme : DEFAULT_THEME
  if (shown === toolbarTheme) return
  toolbarTheme = shown
  Promise.resolve(actionApi?.setIcon?.({ path: TOOLBAR_ICONS[shown] })).catch((err) =>
    log.warn("Failed to set the toolbar icon", err)
  )
})
// A browser restart puts the manifest's icon back: waking here sets the theme's again.
chrome.runtime.onStartup.addListener(() => {})

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== "install") return
  const data = await chrome.storage.local.get(["app"])
  if (!(data?.app && data.app.onboarded === "TRUE"))
    chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") })
})

const readySub = passwordStore.isLoggedIn.subscribe(async (isLoggedIn) => {
  if (isLoggedIn !== "TRUE") return
  await cryptoReady
  readySub.unsubscribe()
  setWalletReady()
})

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "wakeup") sendResponse({ status: "awake" })
})

// Silt Console site access (4.5.1): its scripts follow the sites the person has allowed.
initConsoleAccess()

// The wallet's own pages, and the dApp bridge on allowed sites (WALLET-DAPP-API.md). The dApp
// service checks the site's origin itself and only ever answers with what that site may see.
chrome.runtime.onConnect.addListener((_port): void => {
  if (_port.name === DAPP_PORT) {
    // Attach at once: a port drops messages that arrive before its listener.
    dappService.handlePort(_port)
    return
  }
  assert(
    _port.name === PORT_EXTENSION &&
      _port.sender?.id === chrome.runtime.id &&
      _port.sender.url?.startsWith(chrome.runtime.getURL("")),
    `Unknown connection from ${_port.name}`
  )
  let port: chrome.runtime.Port | undefined = _port
  // biome-ignore lint/suspicious/noExplicitAny: messages are validated by the handler
  const messageHandler = async (data: any) => {
    try {
      await cryptoReady
    } catch {
      port?.disconnect()
      return
    }
    if (port) talismanHandler(data, port)
  }
  port.onMessage.addListener(messageHandler)
  const disconnectHandler = () => {
    port?.onMessage.removeListener(messageHandler)
    port?.onDisconnect.removeListener(disconnectHandler)
    port = undefined
  }
  port.onDisconnect.addListener(disconnectHandler)
})

sessionStore.reset().catch((err) => {
  log.error("Failed to reset session store", err)
})
