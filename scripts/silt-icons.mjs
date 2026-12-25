// Writes the toolbar icons of the Opal and Lagoon themes (apps/extension/public/icons/), drawn
// from public/favicon.svg in each theme's colours from src/ui/theme/themes.json. Estuary keeps the
// package's own favicon PNGs. Headless; no window opens.
//   CHROMIUM=<Playwright Chromium, as for rehearsal/> node scripts/silt-icons.mjs
import { mkdirSync, readFileSync } from "node:fs"
import { chromium } from "@playwright/test"

const EXT = new URL("../apps/extension/", import.meta.url)
const themes = JSON.parse(readFileSync(new URL("src/ui/theme/themes.json", EXT), "utf8"))
const svg = readFileSync(new URL("public/favicon.svg", EXT), "utf8")
const out = new URL("public/icons/", EXT)
mkdirSync(out, { recursive: true })

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM })
try {
  for (const name of ["opal", "lagoon"]) {
    const { primary, onPrimary } = themes[name].dark
    const themed = svg
      .replace('fill="#FFB27A"', `fill="${primary}"`)
      .replace('fill="#2A1206"', `fill="${onPrimary}"`)
    if (themed === svg) throw new Error("favicon.svg colours changed: update this script")
    for (const size of [16, 24, 32]) {
      const page = await browser.newPage({ viewport: { width: size, height: size } })
      await page.setContent(
        `<html><body style="margin:0;background:transparent">${themed.replace(
          "<svg ",
          `<svg style="display:block;width:${size}px;height:${size}px" `
        )}</body></html>`
      )
      await page.screenshot({
        path: new URL(`${name}-${size}.png`, out).pathname,
        omitBackground: true,
      })
      await page.close()
    }
  }
} finally {
  await browser.close()
}
