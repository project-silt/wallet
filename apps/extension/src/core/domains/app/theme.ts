// SPDX-License-Identifier: GPL-3.0-or-later
export const THEMES = ["estuary", "opal", "lagoon"] as const
export type Theme = (typeof THEMES)[number]
export const DEFAULT_THEME: Theme = "estuary"
