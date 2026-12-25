// 4.3.8: each theme's picture behind the balance (popup and full screen) and on the welcome screen,
// with Settings → Appearance "Artwork" (the default) or "Gradient only". The logo in the theme's
// colour. Text on the picture is measured: every pixel under each line against its colour, with
// the text hidden, at 360 and 400 px (popup) and 1280 px (full screen, welcome).
// Signing screens stay clear of the picture (W7): a send review in each theme with the artwork on.
// Headless. The throwaway account gets 0.2 testnet SILT for the review, signs nothing, and gives it
// back.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=private-dir SHOTS=dir EXT=dir \
//     node art438.ts
import { readFileSync } from "node:fs"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { giveBack, makeAccount, sendOrStop } from "./account42.ts"
import { funder } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { parseAmount } from "./lib/units.ts"
import { openWallet } from "./wallet.ts"

const themes = JSON.parse(
  readFileSync(new URL("../apps/extension/src/ui/theme/themes.json", import.meta.url), "utf8")
)
const NAMES = Object.keys(themes) as string[]
const wallet = await openWallet("art438")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)

const open = async (path: string, width: number, height: number, wait = 4000) => {
  const page = await ctx.newPage()
  await page.setViewportSize({ width, height })
  await page.goto(url(path))
  await page.waitForTimeout(wait)
  return page
}

/** Theme and artwork straight into the stored settings, as Settings → Appearance does. */
const choose = async (page: Page, theme: string, art: boolean) => {
  await page.evaluate(
    async ([theme, art]) => {
      const chrome = (globalThis as any).chrome
      const { settings = {} } = await chrome.storage.local.get("settings")
      await chrome.storage.local.set({ settings: { ...settings, theme, themeArt: art } })
    },
    [theme, art] as const
  )
  await page.waitForTimeout(1200)
}

type Line = { text: string; color: string; size: number; bold: boolean; box: number[] }

/**
 * The worst contrast under each line of text inside `selector`: the text is made invisible, the
 * page is photographed, and each pixel under the line is compared with the text's own colour.
 * WCAG: 4.5 for normal text, 3 for large (24 px, or 18.66 px bold).
 */
const contrast = async (page: Page, selector: string, label: string) => {
  const lines: Line[] = await page.evaluate((sel) => {
    const out: Line[] = []
    for (const root of document.querySelectorAll(sel)) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent?.trim()
        const el = n.parentElement
        if (!text || !el) continue
        const style = getComputedStyle(el)
        if (style.visibility === "hidden" || Number(style.opacity) === 0) continue
        const range = document.createRange()
        range.selectNodeContents(n)
        const r = range.getBoundingClientRect()
        if (r.width < 2 || r.height < 2) continue
        out.push({
          text: text.slice(0, 24),
          color: style.color,
          size: Number.parseFloat(style.fontSize),
          bold: Number(style.fontWeight) >= 700,
          box: [r.left, r.top, r.width, r.height].map(Math.round),
        })
      }
    }
    return out
  }, selector)
  const each = selector.split(",").map((s) => s.trim())
  await page.addStyleTag({
    content: `${each.flatMap((s) => [s, `${s} *`]).join(", ")} { color: transparent !important; text-shadow: none !important; caret-color: transparent !important }`,
  })
  await page.waitForTimeout(300)
  const png = (await page.screenshot()).toString("base64")
  const results: { text: string; worst: number; need: number }[] = await page.evaluate(
    async ([png, lines]) => {
      const img = new Image()
      img.src = `data:image/png;base64,${png}`
      await img.decode()
      const canvas = document.createElement("canvas")
      canvas.width = img.width
      canvas.height = img.height
      const g = canvas.getContext("2d", { willReadFrequently: true })!
      g.drawImage(img, 0, 0)
      const scale = img.width / window.innerWidth
      const lum = ([r, g, b]: number[]) => {
        const c = [r, g, b].map((v) => {
          const s = v / 255
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
      }
      return lines.map((line) => {
        const fg = (line.color.match(/[\d.]+/g) ?? []).map(Number)
        const lf = lum(fg)
        const [x, y, w, h] = line.box.map((v) => Math.round(v * scale))
        const data = g.getImageData(
          Math.max(0, x),
          Math.max(0, y),
          Math.max(1, w),
          Math.max(1, h)
        ).data
        const ratios: number[] = []
        for (let i = 0; i < data.length; i += 4) {
          const lb = lum([data[i], data[i + 1], data[i + 2]])
          ratios.push((Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05))
        }
        ratios.sort((a, b) => a - b)
        // the 1st percentile: a single anti-aliased pixel of a thin line is not the background
        const worst = ratios[Math.floor(ratios.length * 0.01)] ?? 21
        const large = line.size >= 24 || (line.bold && line.size >= 18.66)
        return { text: line.text, worst: Math.round(worst * 100) / 100, need: large ? 3 : 4.5 }
      })
    },
    [png, lines] as const
  )
  const low = results.filter((r) => r.worst < r.need)
  const least = results.reduce((a, b) => (b.worst / b.need < a.worst / a.need ? b : a), results[0])
  check(
    `${label}: text readable on the picture (${results.length} lines)`,
    results.length > 0 && !low.length,
    low.length
      ? low.map((r) => `"${r.text}" ${r.worst} < ${r.need}`).join("; ")
      : least
        ? `lowest "${least.text}" ${least.worst} (needs ${least.need})`
        : "no text found"
  )
}

const artShown = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLImageElement>("[data-testid=theme-art]")].map((i) => ({
      theme: i.dataset.themeArt,
      src: i.currentSrc || i.src,
      loaded: i.complete && i.naturalWidth > 0,
    }))
  )
const fromPackage = (src: string) =>
  src.startsWith("chrome-extension://") || src.startsWith("data:")

const logoColour = (page: Page) =>
  page.evaluate(() => {
    const tile = document.querySelector("svg[aria-label='Silt Wallet'] rect")
    return tile ? getComputedStyle(tile).fill : null
  })
const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(", ")})`

// 1. Welcome, before any account: every theme, picture on and off.
{
  const welcome = await open("onboarding.html", 1280, 800)
  await welcome.getByTestId("onboarding-new-wallet-button").waitFor()
  check("a new wallet shows the artwork by default", (await artShown(welcome)).length === 1)
  for (const name of NAMES) {
    for (const art of [true, false]) {
      await choose(welcome, name, art)
      const shown = await artShown(welcome)
      check(
        `welcome ${name} ${art ? "artwork" : "gradient only"}: ${art ? "the theme's picture, from the package" : "no picture"}`,
        art
          ? shown.length === 1 &&
              shown[0].theme === name &&
              shown[0].loaded &&
              fromPackage(shown[0].src)
          : shown.length === 0,
        JSON.stringify(shown.map((s) => ({ ...s, src: s.src.slice(0, 40) })))
      )
      check(
        `welcome ${name}: the logo is the theme's colour`,
        (await logoColour(welcome)) === rgb(themes[name].dark.primary),
        String(await logoColour(welcome))
      )
      await shot(welcome, `welcome-${name}-${art ? "art" : "gradient"}`)
    }
  }
  for (const name of NAMES)
    for (const width of [1280, 360]) {
      const page = await open("onboarding.html", width, width === 360 ? 640 : 800, 500)
      await choose(page, name, true)
      await page.getByTestId("onboarding-new-wallet-button").waitFor()
      await contrast(page, ".welcome-text, .welcome-button > div", `welcome ${name} at ${width}`)
      await page.close()
    }
  await welcome.close()
}

// 2. With an account: the balance card in the popup and full screen.
const account = await makeAccount(wallet, "My account")
await account.tab.close()
const popup = await open("popup.html#/portfolio", 400, 600)
const full = await open("dashboard.html#/portfolio", 1280, 800)
for (const name of NAMES) {
  for (const art of [true, false]) {
    await choose(popup, name, art)
    for (const [page, where] of [
      [popup, "popup"],
      [full, "full screen"],
    ] as const) {
      await page
        .getByTestId("balance-card")
        .first()
        .waitFor()
        .catch(async (e) => {
          await shot(page, `stuck-${where.replace(" ", "-")}`)
          throw e
        })
      await page.waitForTimeout(600)
      const shown = await artShown(page)
      check(
        `${where} ${name} ${art ? "artwork" : "gradient only"}: ${art ? "the theme's picture behind the balance" : "no picture"}`,
        art
          ? shown.length === 1 &&
              shown[0].theme === name &&
              shown[0].loaded &&
              fromPackage(shown[0].src)
          : shown.length === 0,
        JSON.stringify(shown.map((s) => ({ ...s, src: s.src.slice(0, 40) })))
      )
      await shot(
        page,
        `${where === "popup" ? "popup" : "full"}-${name}-${art ? "art" : "gradient"}`
      )
    }
  }
  check(
    `full screen ${name}: the logo is the theme's colour`,
    (await logoColour(full)) === rgb(themes[name].dark.primary),
    String(await logoColour(full))
  )
}

// 3. Contrast on the card, with the picture on, at each width.
for (const name of NAMES)
  for (const [path, width, height, where] of [
    ["popup.html#/portfolio", 360, 600, "popup"],
    ["popup.html#/portfolio", 400, 600, "popup"],
    ["dashboard.html#/portfolio", 1280, 800, "full screen"],
  ] as const) {
    const page = await open(path, width, height, 500)
    await choose(page, name, true)
    await page.getByTestId("balance-card").first().waitFor()
    await page.waitForTimeout(1500)
    await contrast(page, "[data-testid=balance-card]", `${where} ${name} at ${width}`)
    await page.close()
  }

// 4. Settings → Appearance: the choice, "Artwork" first and chosen on a new wallet.
{
  const settings = await open("dashboard.html#/settings/appearance", 1280, 800)
  await choose(settings, "estuary", true)
  const art = settings.getByRole("button", { name: "Artwork", exact: true })
  const plain = settings.getByRole("button", { name: "Gradient only", exact: true })
  check(
    "Appearance offers Artwork and Gradient only",
    (await art.count()) === 1 && (await plain.count()) === 1
  )
  await plain.click()
  await settings.waitForTimeout(800)
  const stored = await settings.evaluate(
    async () => (await (globalThis as any).chrome.storage.local.get("settings")).settings.themeArt
  )
  check("choosing Gradient only is kept", stored === false, String(stored))
  await shot(settings, "settings-appearance-gradient")
  await art.click()
  await settings.waitForTimeout(800)
  await shot(settings, "settings-appearance-art")
  check(
    "choosing Artwork puts it back",
    (await settings.evaluate(
      async () => (await (globalThis as any).chrome.storage.local.get("settings")).settings.themeArt
    )) === true
  )
  await settings.close()
}

// 5. A send review with the artwork on: no picture on it, nothing over the address and amount, no
// blur, and its text as readable as anywhere else (W7).
await sendOrStop(
  check,
  "fund the throwaway for a review",
  funder,
  transferSilt(account.own, parseAmount("0.2"))
)
for (const name of NAMES) {
  const page = await open(`popup.html#/send?from=${account.own}`, 400, 600, 2500)
  await choose(page, name, true)
  await page.getByTestId("token-picker-row").first().click({ timeout: 30_000 })
  await page.getByPlaceholder("Enter address").fill(funder.ss58Address)
  await page.waitForTimeout(1500)
  await page.keyboard.press("Enter")
  await page.locator("input").first().fill("0.01", { timeout: 30_000 })
  const button = page.locator("[data-testid=component-review-button]:not([disabled])")
  await button.waitFor({ timeout: 60_000 })
  await button.click()
  const card = page.getByTestId("review-details")
  await card.waitFor({ timeout: 30_000 })
  // measured once the review shows the amount, not after a fixed wait
  await page.waitForFunction(
    () =>
      (document.querySelector("[data-testid=review-details]")?.textContent ?? "").includes("0.01"),
    null,
    { timeout: 30_000 }
  )
  await page.waitForTimeout(500)
  await shot(page, `review-${name}-art`)
  const clear = await page.evaluate(() => {
    const card = document.querySelector("[data-testid=review-details]") as HTMLElement
    const r = card.getBoundingClientRect()
    const covered: string[] = []
    for (let i = 1; i < 10; i++)
      for (let j = 1; j < 10; j++) {
        const x = r.left + (r.width * i) / 10
        const y = r.top + (r.height * j) / 10
        const top = document.elementFromPoint(x, y)
        if (!top || !(card === top || card.contains(top)))
          covered.push(`${Math.round(x)},${Math.round(y)}`)
      }
    const blurred: string[] = []
    for (let el: HTMLElement | null = card; el; el = el.parentElement) {
      const st = getComputedStyle(el)
      if (/blur/.test(st.filter) || /blur/.test(st.backdropFilter)) blurred.push(el.tagName)
    }
    for (const el of card.querySelectorAll<HTMLElement>("*")) {
      const st = getComputedStyle(el)
      if (/blur/.test(st.filter)) blurred.push(el.tagName)
    }
    return {
      art: document.querySelectorAll("[data-testid=theme-art]").length,
      covered,
      blurred,
    }
  })
  check(
    `review ${name}: no picture on the signing screen, nothing over the review, no blur`,
    clear.art === 0 && !clear.covered.length && !clear.blurred.length,
    JSON.stringify(clear)
  )
  await contrast(page, "[data-testid=review-details]", `review ${name}`)
  await page.close()
}
await giveBack(check, account)

// 6. The toolbar icons the background sets are in the package (a headless browser has no toolbar).
{
  const [sw] = ctx.serviceWorkers()
  const source = readFileSync(
    new URL("../apps/extension/src/core/background.ts", import.meta.url),
    "utf8"
  )
  const paths = [...source.matchAll(/"(\/(?:icons\/[a-z]+|favicon\d+x\d+-prod)[^"]*\.png)"/g)].map(
    (m) => m[1]
  )
  const found = await sw.evaluate(
    async (paths) => Promise.all(paths.map(async (p) => (await fetch(p)).ok && p)),
    paths
  )
  check(
    "toolbar icons for all three themes are in the package",
    paths.length === 9 && found.every(Boolean),
    paths.join(" ")
  )
}

process.exit((await finish()) ? 1 : 0)
