// 4.4 trading: a subnet's page shows price, 24h volume, market cap, circulating supply and issued
// per day, a "Subnet details" link to its page on the explorer, and each validator's daily yield.
// Tables keep every column and scroll sideways in a narrow window, with nothing cut off: the
// subnet list, a subnet's page and its trades, the portfolio, at full-screen and popup sizes.
// Headless and read-only: a new wallet, no account funded, nothing signed.
//
//   CHROMIUM=… EXT=dir SHOTS=dir [NETUID=2] node trading44.ts
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { chooseTestnet, openWallet, startNew } from "./wallet.ts"

const NETUID = Number(process.env.NETUID ?? 2)
const { ctx, url, shot, check, finish } = await openWallet("trading44")
ctx.setDefaultTimeout(30_000)
const tab = await ctx.newPage()
await startNew(tab, url)
await tab.getByTestId("onboarding-backup-later-button").click()
await tab.waitForTimeout(5000)
// 4.4: mainnet by default, the testnet only when chosen
await chooseTestnet(tab, url)

/**
 * What can't be seen: sideways scrolling that wasn't meant (a box without scroll-x or
 * scroll-thin), and words that end past the window or a box that clips them. A box that scrolls
 * sideways on purpose doesn't clip: what is past its edge is a scroll away.
 */
const problems = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = []
    const name = (e: Element) =>
      `${e.tagName.toLowerCase()} "${(e.textContent ?? "").trim().slice(0, 30)}"`
    const meant = (e: Element) =>
      /\b(scroll-x|scroll-thin|no-scrollbar)\b/.test(e.getAttribute("class") ?? "")
    for (const e of document.querySelectorAll("*")) {
      const style = getComputedStyle(e)
      if (
        /auto|scroll/.test(style.overflowX) &&
        e.scrollWidth > e.clientWidth + 1 &&
        e.clientWidth &&
        !meant(e)
      )
        found.push(`sideways scrolling ${e.scrollWidth} > ${e.clientWidth}: ${e.id || name(e)}`)
    }
    for (const e of document.querySelectorAll("button, a, input, h1, h2, span, p, div")) {
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())
      if (!own && !/^(BUTTON|A|INPUT)$/.test(e.tagName)) continue
      const style = getComputedStyle(e)
      if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0")
        continue
      const range = document.createRange()
      range.selectNodeContents(e)
      const r = own ? range.getBoundingClientRect() : e.getBoundingClientRect()
      if (!r.width || !r.height) continue
      let right = innerWidth
      let ellipsis = false
      let scrolled = false
      for (let p: Element | null = e; p; p = p.parentElement) {
        const s = getComputedStyle(p)
        if (s.textOverflow === "ellipsis") ellipsis = true
        if (meant(p)) {
          scrolled = true
          break
        }
        if (s.overflowX !== "visible") right = Math.min(right, p.getBoundingClientRect().right)
      }
      if (!scrolled && !ellipsis && r.right > right + 2)
        found.push(`cut off by ${Math.round(r.right - right)} px: ${name(e)}`)
    }
    return [...new Set(found)]
  })

/** Scroll every sideways box to its end and check its last words can be reached. */
const scrollEnds = (page: Page) =>
  page.evaluate(() => {
    const boxes = [...document.querySelectorAll(".scroll-x, .scroll-thin")].filter(
      (e) => e.scrollWidth > e.clientWidth + 1
    ) as HTMLElement[]
    const hidden: string[] = []
    for (const b of boxes) {
      b.scrollLeft = b.scrollWidth
      const edge = b.getBoundingClientRect().right
      for (const t of b.querySelectorAll("span, div, a, button")) {
        const own = [...t.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())
        if (!own) continue
        const r = t.getBoundingClientRect()
        if (r.width && r.right > edge + 2) hidden.push((t.textContent ?? "").trim().slice(0, 20))
      }
    }
    return { count: boxes.length, hidden }
  })

const SIZES = (process.env.SIZES ?? "1440x900,1280x720,1100x700,900x600,768x600,640x400")
  .split(",")
  .map((s) => s.split("x").map(Number))

// ---- the subnet's page -----------------------------------------------------------------------
await tab.setViewportSize({ width: 1440, height: 900 })
await tab.goto(url(`dashboard.html#/bittensor/subnets/${NETUID}`))
await tab.getByText("Circulating supply").waitFor({ timeout: 60_000 })
await tab.waitForTimeout(8000)
const figures = await tab.getByTestId("subnet-figures").innerText()
// the token's name from the price line ("1 ORCA = 2.278 SILT"): the figures show numbers only
const symbol = /\b1 (\S+) = /.exec(await tab.locator("body").innerText())?.[1] ?? `SN${NETUID}`
console.log(`     figures: ${figures.replace(/\s+/g, " ")}`)
for (const label of ["24h volume", "Market cap", "Circulating supply", "Issued per day"])
  check(`the subnet's page shows "${label}"`, figures.includes(label))
// one number format, as siltapp (Lee, Dec 15): 2 decimals, K/M/B/T from 10,000, separators
const NUM = "\\d{1,3}(,\\d{3})*\\.\\d{2}[KMBT]?"
check(
  "circulating supply and market cap have values",
  new RegExp(`Circulating supply\\s+${NUM}(\\s|$)`).test(figures) &&
    new RegExp(`Market cap\\s+(${NUM} SILT|—)`).test(figures),
  figures
)
check(
  "issued per day and circulating supply: the number only, no token name",
  new RegExp(`Issued per day\\s+(${NUM}|—)\\s*$`).test(figures.trim()) &&
    !new RegExp(`Circulating supply\\s+${NUM}[ \\t]+[A-Za-z]`).test(figures),
  figures
)
check("no lower-case k and no '< 0.0001' anywhere", !/\d[kmb]\b|< 0\.0001/.test(figures), figures)
const page = await tab.innerText("body")
check("no owner on the subnet's page", !/owner/i.test(page))
check("no 'for display only' note", !/for display only/i.test(page))
const link = tab.getByTestId("subnet-details-link")
check(
  "Subnet details opens its page on the testnet explorer, in a new tab",
  (await link.getAttribute("href")) === `https://testnet.siltapp.io/#subnets/${NETUID}` &&
    (await link.getAttribute("target")) === "_blank" &&
    /noopener/.test((await link.getAttribute("rel")) ?? ""),
  `${await link.getAttribute("href")}`
)
await shot(tab, "subnet-1440")

// validators and their daily yield
await tab.getByRole("tab", { name: "Validators" }).click()
await tab.getByText("Daily yield").first().waitFor({ timeout: 60_000 })
await tab.waitForTimeout(1500)
const rows = await tab.getByTestId("token-picker-row").allInnerTexts()
const withYield = rows.filter((r) => /≈ \d[\d,]*\.\d{2}% a day/.test(r))
console.log(`     validators: ${rows.length}, with a daily yield: ${withYield.length}`)
console.log(`     first: ${(withYield[0] ?? "").replace(/\s+/g, " ")}`)
check("validators show a daily yield", withYield.length > 0)
await shot(tab, "subnet-validators-1440")

await tab.getByRole("tab", { name: "All trades" }).click()
await tab.waitForTimeout(3000)
for (const [width, height] of SIZES) {
  await tab.setViewportSize({ width, height })
  await tab.waitForTimeout(600)
  const list = await problems(tab)
  await shot(tab, `subnet-${width}`)
  const ends = await scrollEnds(tab)
  if (ends.count && process.env.SHOTS)
    for (const [i, box] of (await tab.locator(".scroll-x, .scroll-thin").all()).entries())
      if (await box.evaluate((b) => b.scrollWidth > b.clientWidth + 1)) {
        await box.scrollIntoViewIfNeeded()
        await box.screenshot({ path: `${process.env.SHOTS}/subnet-${width}-scrolled-${i}.png` })
      }
  await tab.evaluate(() => {
    for (const b of document.querySelectorAll(".scroll-x, .scroll-thin")) b.scrollLeft = 0
  })
  check(
    `subnet page at ${width} x ${height}`,
    !list.length && !ends.hidden.length,
    [...list.slice(0, 4), ...ends.hidden.map((h) => `unreachable "${h}"`)].join("; ")
  )
}

// ---- the subnet list ---------------------------------------------------------------------------
await tab.setViewportSize({ width: 1440, height: 900 })
await tab.goto(url("dashboard.html#/bittensor/subnets"))
await tab.waitForTimeout(8000)
const headers = [
  "Subnet",
  "Price (SILT)",
  "Balance",
  "Staked",
  "Market cap (SILT)",
  "Issued per day",
  "7d price",
]
for (const [width, height] of SIZES) {
  await tab.setViewportSize({ width, height })
  await tab.waitForTimeout(600)
  const list = await problems(tab)
  const shown = await tab.evaluate(
    (names) =>
      names.filter((n) =>
        [...document.querySelectorAll("[role=columnheader], [role=row] *")].some(
          (e) => e.textContent?.trim() === n && (e as HTMLElement).offsetWidth > 0
        )
      ),
    headers
  )
  await shot(tab, `subnets-${width}`)
  const ends = await scrollEnds(tab)
  if (ends.count) {
    // the table itself, scrolled to its last column
    const table = tab.locator("[role=table]").first()
    await table.scrollIntoViewIfNeeded()
    if (process.env.SHOTS)
      await table.screenshot({ path: `${process.env.SHOTS}/subnets-${width}-table-scrolled.png` })
  }
  // the header moves with the table
  const lined = await tab.evaluate(() => {
    const boxes = [...document.querySelectorAll(".no-scrollbar, [role=table]")] as HTMLElement[]
    return boxes.map((b) => b.scrollLeft)
  })
  check(
    `subnet list at ${width} x ${height}: every column, nothing cut`,
    !list.length && shown.length === headers.length && !ends.hidden.length,
    [...list.slice(0, 4), `columns ${shown.join(",")}`, `scroll ${lined.join(",")}`].join("; ")
  )
  await tab.evaluate(() => {
    for (const b of document.querySelectorAll(".scroll-x, .no-scrollbar")) b.scrollLeft = 0
  })
}

// ---- portfolio and popup -----------------------------------------------------------------------
for (const [file, route] of [
  ["portfolio", "/portfolio/tokens"],
  ["asset", "/portfolio/tokens/SILT"],
] as const) {
  await tab.setViewportSize({ width: 1440, height: 900 })
  await tab.goto(url(`dashboard.html#${route}`))
  await tab.waitForTimeout(5000)
  for (const [width, height] of SIZES) {
    await tab.setViewportSize({ width, height })
    await tab.waitForTimeout(500)
    const list = await problems(tab)
    await shot(tab, `${file}-${width}`)
    check(`${file} at ${width} x ${height}`, !list.length, list.slice(0, 4).join("; "))
  }
}
// The popup is always 400 px wide (entrypoints/popup/index.html): its order book and trades
for (const [file, route] of [
  ["popup", "/portfolio"],
  ["popup-tokens", "/portfolio/tokens"],
] as const) {
  await tab.setViewportSize({ width: 400, height: 600 })
  await tab.goto(url("dashboard.html"))
  await tab.goto(url(`popup.html#${route}`))
  await tab.waitForTimeout(4000)
  const list = await problems(tab)
  await shot(tab, file)
  check(`${file} at 400 x 600`, !list.length, list.slice(0, 4).join("; "))
}
{
  const modal = tab.locator("#swap-modal")
  await tab.goto(url("popup.html#/portfolio"))
  await tab.waitForTimeout(3000)
  await tab.getByRole("button", { name: "Swap", exact: true }).first().click()
  await modal.getByText("Select token").first().waitFor()
  const buttons = modal.locator("button[aria-haspopup=dialog]")
  for (const [i, name] of [
    [0, "SILT"],
    [1, symbol],
  ] as const) {
    await buttons.nth(i).click()
    const picker = tab.locator("#swap-modal-token-picker")
    await picker.getByTestId("token-picker-row").first().waitFor()
    await picker.getByPlaceholder("Search by token").fill(name)
    await tab.waitForTimeout(600)
    await picker.getByTestId("picker-token-name").getByText(name, { exact: true }).first().click()
    await tab.waitForTimeout(800)
  }
  const market = modal.getByRole("button", { name: /^Order book/ })
  await market.scrollIntoViewIfNeeded()
  await market.click()
  await modal.getByTestId("order-book").waitFor()
  await tab.waitForTimeout(1500)
  let list = await problems(tab)
  await shot(tab, "popup-order-book")
  check("the order book at 400 x 600", !list.length, list.slice(0, 4).join("; "))
  await modal.getByText("Recent trades").click()
  await tab.waitForTimeout(4000)
  list = await problems(tab)
  await shot(tab, "popup-recent-trades")
  check("recent trades at 400 x 600", !list.length, list.slice(0, 4).join("; "))
}

const failed = await finish()
console.log(failed ? `\n${failed} FAILED` : "\nAll passed")
process.exit(failed ? 1 : 0)
