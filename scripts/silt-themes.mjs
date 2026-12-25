// Writes apps/extension/src/ui/styles/themes.css from src/ui/theme/themes.json: the dark colours of
// Silt's three directions (siltapp/design/directions/tokens.json) under Talisman's own variables.
//   node scripts/silt-themes.mjs
import { readFileSync, writeFileSync } from "node:fs"

const APP = new URL("../apps/extension/src/ui/", import.meta.url)
const themes = JSON.parse(readFileSync(new URL("theme/themes.json", APP), "utf8"))

const rgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
/** a colour `part` of the way from one to the other */
const mix = (from, to, part) =>
  `#${rgb(from)
    .map((v, i) =>
      Math.round(v + (rgb(to)[i] - v) * part)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`

const variables = (c) => {
  // Talisman's greys in order: 900 and 850 are cards, 800 and 750 stand on them, 700 is a line.
  const color = {
    white: c.fg,
    black: c.bg,
    "black-primary": c.bg,
    "black-secondary": c.card,
    "black-tertiary": c.raised,
    "body-disabled": mix(c.muted, c.bg, 0.45),
    "body-inactive": mix(c.muted, c.bg, 0.18),
    "body-secondary": c.muted,
    body: c.fg,
    "body-black": c.bg,
    field: c.card,
    pill: c.raised,
    "alert-success": c.up,
    "alert-warn": c.warn,
    "alert-error": c.down,
    green: c.up,
    "green-500": c.up,
    orange: c.warn,
    "orange-400": c.warn,
    "orange-500": c.warn,
    red: c.down,
    "red-400": c.down,
    "red-500": c.down,
    primary: c.primary,
    // the marks on the logo's tile (theme/logos)
    "on-primary": c.onPrimary,
    "primary-500": c.primary,
    "primary-700": mix(c.primary, c.bg, 0.1),
    "brand-orange": c.down,
    "grey-50": c.fg,
    "grey-100": mix(c.fg, c.muted, 0.15),
    "grey-200": mix(c.fg, c.muted, 0.3),
    "grey-300": mix(c.fg, c.muted, 0.55),
    "grey-400": c.muted,
    "grey-500": mix(c.muted, c.bg, 0.18),
    "grey-600": mix(c.muted, c.bg, 0.45),
    "grey-700": c.border,
    "grey-750": mix(c.raised, c.border, 0.4),
    "grey-800": c.raised,
    "grey-850": c.card,
    "grey-900": mix(c.card, c.bg, 0.2),
    "price-up": c.up,
    "price-down": c.down,
    buy: c.up,
    sell: c.down,
  }
  // a picture can't read a variable, so the tick of a checkbox has its colour written in
  const tick = `url("data:image/svg+xml,%3csvg viewBox='0 0 20 20' fill='none' xmlns='http://www.w3.org/2000/svg'%3e%3cpath d='M14.6667 6.5L8.25001 12.9167L5.33334 10' stroke='%23${c.primary.slice(1)}' stroke-width='1.33333' stroke-linecap='round' stroke-linejoin='round' /%3e%3c/svg%3e")`
  return [
    ...Object.entries(color).map(([name, value]) => `  --color-${name}: ${value.toLowerCase()};`),
    `  --image-checkbox-tick: ${tick};`,
  ].join("\n")
}

const css = Object.entries(themes).map(
  ([name, theme]) => `${name === "estuary" ? ":root" : `:root[data-silt-theme="${name}"]`} {
${variables(theme.dark)}
}
`
)
writeFileSync(
  new URL("styles/themes.css", APP),
  `/* Written by scripts/silt-themes.mjs from theme/themes.json. Don't edit by hand. */\n\n${css.join("\n")}`
)
