// SPDX-License-Identifier: GPL-3.0-or-later
// The three themes: each variable is set in each, and text can be read (WCAG contrast).
import { readFileSync } from "node:fs"
import { THEMES } from "@core/domains/app/theme"
import themes from "@ui/theme/themes.json"
import { describe, expect, it } from "vitest"

const css = readFileSync(new URL("./themes.css", import.meta.url), "utf8")
const blocks = css.split(/^:root/m).slice(1)
const colors = blocks.map((block) =>
  Object.fromEntries(
    [...block.matchAll(/--color-([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]])
  )
)
const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe("themes", () => {
  it("are the three Lee chose, Estuary first", () => {
    expect(Object.keys(themes)).toEqual([...THEMES])
    expect(blocks).toHaveLength(3)
    for (const c of colors) expect(Object.keys(c)).toEqual(Object.keys(colors[0]))
  })
  it.each(THEMES.map((name, i) => [name, colors[i]] as const))("%s can be read", (name, c) => {
    expect(c.black).toBe(themes[name].dark.bg.toLowerCase())
    for (const back of ["black", "grey-900", "grey-850", "grey-800"])
      for (const text of [
        "body",
        "body-secondary",
        "primary",
        "alert-warn",
        "alert-error",
        "buy",
        "sell",
      ])
        expect(contrast(c[text], c[back]), `${text} on ${back}`).toBeGreaterThanOrEqual(4.5)
    for (const back of ["black", "grey-900", "grey-850"])
      expect(contrast(c["body-inactive"], c[back]), `inactive on ${back}`).toBeGreaterThanOrEqual(
        4.5
      )
    // the thin scrollbar of a table that scrolls sideways (styles.css scroll-x): 3:1, as any control
    for (const back of ["black", "grey-900", "grey-850"])
      expect(contrast(c["grey-600"], c[back]), `scrollbar on ${back}`).toBeGreaterThanOrEqual(3)
    expect(contrast(c.black, c.primary)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(c.black, c["primary-700"])).toBeGreaterThanOrEqual(4.5)
  })
})
