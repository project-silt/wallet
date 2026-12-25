// SPDX-License-Identifier: GPL-3.0-or-later
// Settings → Appearance: three sets of colours under Talisman's variables (styles/themes.css).
import { DEFAULT_THEME, THEMES, type Theme } from "@core/domains/app/theme"
import themes from "@ui/theme/themes.json"
import { useLayoutEffect } from "react"

import { useSettingValue } from "./settings"

/** An unknown value, such as one from a later version, is the default. */
export const useTheme = (): Theme => {
  const theme = useSettingValue("theme")
  return THEMES.includes(theme) ? theme : DEFAULT_THEME
}

export const useThemeColors = () => themes[useTheme()]

/**
 * Puts the setting on the page, where the stylesheet reads it. The copy in localStorage is for
 * public/theme.js, which needs it before the settings are read.
 */
export const useApplyTheme = () => {
  const theme = useTheme()
  useLayoutEffect(() => {
    const root = document.documentElement
    if (theme === DEFAULT_THEME) delete root.dataset.siltTheme
    else root.dataset.siltTheme = theme
    document.querySelector("meta[name=theme-color]")?.setAttribute("content", themes[theme].dark.bg)
    try {
      localStorage.setItem("silt-theme", theme)
    } catch {
      // site storage is blocked: only the first paint of a new window is in Estuary (W7, TH-1)
    }
  }, [theme])
}
