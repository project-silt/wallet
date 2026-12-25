// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from Talisman Wallet v3.7.1. Currency, NFT, earn, swap, Ledger and analytics settings removed.
import { DEBUG } from "@common/constants"

import type { TokenRateCurrency } from "@talismn/token-rates"

import { StorageProvider } from "../../libs/Store"
import type { IdenticonType } from "../accounts/types"
import { DEFAULT_THEME, type Theme } from "./theme"

export interface SettingsStoreData {
  /** hide amounts on screen, for example while sharing a screen */
  hideBalances: boolean
  /** undefined = show all accounts */
  selectedAccount?: string
  autoLockMinutes: number
  /** reveal extra details such as raw call data and runtime versions */
  developerMode: boolean
  identiconType: IdenticonType
  hideDust: boolean
  /** persists the collapsed folders in the dashboard account picker */
  collapsedFolders?: string[]
  /** values are shown in SILT; there is no other choice */
  selectedCurrency: TokenRateCurrency
  newFeaturesDismissed: string
  tokensSortBy: "name" | "total" | "locked" | "available"
  theme: Theme
  /** the theme's picture behind the balance and on the welcome screen; off = the gradient only */
  themeArt: boolean
  /** Settings → Subnet tools: registration, hotkeys, weights, emissions and take */
  subnetDeveloperMode: boolean
  /** Settings → "Confirm every transaction twice" (4.5.0): a second Confirm step before signing */
  confirmEveryTransaction: boolean
}

class SettingsStore extends StorageProvider<SettingsStoreData> {}

const DEFAULT_SETTINGS: SettingsStoreData = {
  hideBalances: false,
  autoLockMinutes: 15,
  developerMode: false,
  identiconType: "talisman-orb",
  hideDust: false,
  selectedCurrency: "silt",
  newFeaturesDismissed: "0",
  tokensSortBy: "total",
  theme: DEFAULT_THEME,
  themeArt: true,
  subnetDeveloperMode: false,
  confirmEveryTransaction: true,
}

export const settingsStore = new SettingsStore("settings", DEFAULT_SETTINGS)

if (DEBUG) {
  // biome-ignore lint/suspicious/noExplicitAny: dev helper
  ;(globalThis as any).resetSettings = () => settingsStore.mutate(() => DEFAULT_SETTINGS)
}
