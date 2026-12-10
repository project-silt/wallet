// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from Talisman Wallet v3.7.1. Currency, NFT, earn, swap, Ledger and analytics settings removed.
import { DEBUG } from "@common/constants"

import { StorageProvider } from "../../libs/Store"

export interface SettingsStoreData {
  /** hide amounts on screen, for example while sharing a screen */
  hideBalances: boolean
  /** undefined = show all accounts */
  selectedAccount?: string
  autoLockMinutes: number
  /** reveal extra details such as raw call data and runtime versions */
  developerMode: boolean
}

class SettingsStore extends StorageProvider<SettingsStoreData> {}

const DEFAULT_SETTINGS: SettingsStoreData = {
  hideBalances: false,
  autoLockMinutes: 15,
  developerMode: false,
}

export const settingsStore = new SettingsStore("settings", DEFAULT_SETTINGS)

if (DEBUG) {
  // biome-ignore lint/suspicious/noExplicitAny: dev helper
  ;(globalThis as any).resetSettings = () => settingsStore.mutate(() => DEFAULT_SETTINGS)
}
