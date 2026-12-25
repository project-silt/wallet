// 4.5.0, tips and the daily return line (Lee). A wallet that only watches a testnet address which
// stakes SILT and ORCA (SN2). On the SILT page (dashboard at 1100, 1280 and 1440 px; popup at
// 400 and 360 px): the return line stays inside its column, its tip opens alone, and the "Total locked
// balance" tip opens from the number only. Then every tip on the main pages is hovered: each opens
// alone, in a box (background, border, padding), inside the window. Sends nothing.
//
//   CHROMIUM=… EXT=<build>/chrome-mv3 [SHOTS=dir] [WATCHED=5…] node tips450.ts
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { untilMainnetAccepted } from "./mainnet443.ts"
import { chooseTestnet, openWallet, PASSWORD } from "./wallet.ts"

/** a public testnet address that stakes SILT and ORCA (SN2), only watched */
const WATCHED = process.env.WATCHED ?? "5Ec6713d5d79Fe52imJRxQ5gk43Z1UEWK5HzmJSwvWEYCpfF"
const { ctx, tab, url, shot, check, finish } = await openWallet("tips450")
await tab.goto(url("onboarding.html"))
await tab.getByTestId("onboarding-watch-button").click()
await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
await tab.getByLabel("Repeat password").fill(PASSWORD)
await tab.getByTestId("onboarding-password-confirm-button").click()
await tab.waitForURL(/dashboard\.html#\/accounts\/add\/watched/, { timeout: 30_000 })
await tab.getByPlaceholder("Choose a name").fill("Watched")
await tab.getByPlaceholder("Enter a Silt address").fill(WATCHED)
await tab.getByRole("button", { name: "Add", exact: true }).click()
await tab.getByText("Account added").first().waitFor({ timeout: 30_000 })
const net = await ctx.newPage()
await untilMainnetAccepted(tab)
await chooseTestnet(net, url)
await net.close()

const openTips = (page: Page) => page.locator('[role="tooltip"]:visible')

/** What is wrong with each open tip: no box, or past the window. */
const tipProblems = (page: Page) =>
  openTips(page).evaluateAll((tips) =>
    tips.flatMap((t) => {
      const s = getComputedStyle(t)
      const r = t.getBoundingClientRect()
      const out: string[] = []
      if (s.backgroundColor === "rgba(0, 0, 0, 0)" || s.backgroundColor === "transparent")
        out.push("no background")
      if (Number.parseFloat(s.paddingTop) < 1) out.push("no padding")
      if (Number.parseFloat(s.borderTopWidth) <= 0) out.push("no border")
      if (s.zIndex === "auto") out.push("no z-index")
      if (r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
        out.push(`past the window (${Math.round(r.left)},${Math.round(r.top)})`)
      return out.length ? [`"${(t.textContent ?? "").slice(0, 40)}": ${out.join(", ")}`] : []
    })
  )

const unhover = async (page: Page) => {
  await page.mouse.move(1, 1)
  await page.waitForTimeout(200)
}

/** Hover each tip's trigger on the page: it opens one tip at most, and that tip is a box. */
const sweep = async (page: Page, where: string) => {
  const triggers = page.locator("[data-state]:visible")
  const n = await triggers.count()
  const doubled: string[] = []
  const broken: string[] = []
  const nested: string[] = []
  let opened = 0
  for (let i = 0; i < n; i++) {
    const el = triggers.nth(i)
    const label = ((await el.textContent().catch(() => "")) ?? "").trim().slice(0, 30)
    const inner = await el
      .evaluate((e) =>
        // a menu button keeps its own data-state; only a tip inside a tip counts
        e.querySelector("[data-state]:not([aria-haspopup])")
          ? `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 50)}`
          : ""
      )
      .catch(() => "")
    if (inner) nested.push(`${label} [${inner}]`)
    const ok = await el
      .hover({ timeout: 1500 })
      .then(() => true)
      .catch(() => false)
    if (!ok) continue
    await page.waitForTimeout(450)
    const count = await openTips(page).count()
    if (count) opened++
    if (count > 1) doubled.push(`${label} → ${count}`)
    broken.push(...(await tipProblems(page)))
    await unhover(page)
  }
  check(`${where}: ${opened} tips opened, none doubled`, doubled.length === 0, doubled.join("; "))
  check(`${where}: every tip is a box inside the window`, broken.length === 0, broken.join("; "))
  check(`${where}: no tip trigger inside another`, nested.length === 0, nested.join("; "))
}

/** Text that runs out of its grid cell into the next (clipped text, as with truncate, is fine). */
const spills = (page: Page) =>
  page.locator(".grid > *:visible").evaluateAll((cells) =>
    cells.flatMap((cell) => {
      const c = cell.getBoundingClientRect()
      const bad: string[] = []
      for (const el of cell.querySelectorAll<HTMLElement>("*")) {
        const r = el.getBoundingClientRect()
        if (!r.width || !el.textContent?.trim()) continue
        let clipped = false
        for (let a = el.parentElement; a && a !== cell.parentElement; a = a.parentElement)
          if (getComputedStyle(a).overflowX !== "visible") clipped = true
        if (clipped) continue
        if (r.left < c.left - 1 || r.right > c.right + 1)
          bad.push(`"${el.textContent.trim().slice(0, 40)}" ${Math.round(c.left - r.left)}px`)
      }
      return bad.slice(0, 1)
    })
  )

const returnLine = (page: Page) => page.getByTestId("holding-return").first()

/** The SILT page's return line: in its column, its tip alone; the locked tip from the number. */
const siltPage = async (page: Page, where: string, file: string) => {
  const line = returnLine(page)
  const seen = await line
    .waitFor({ timeout: 90_000 })
    .then(() => true)
    .catch(() => false)
  check(`${where}: the daily return shows`, seen)
  if (!seen) return
  await page.waitForTimeout(2500)
  const lines = await line.evaluate((e) => {
    const h = Number.parseFloat(getComputedStyle(e).lineHeight) || 16
    return Math.round(e.getBoundingClientRect().height / h)
  })
  const sp = await spills(page)
  check(`${where}: nothing runs out of its column`, sp.length === 0, sp.join("; "))
  await line.hover()
  await page.waitForTimeout(500)
  const tips = await openTips(page).allTextContents()
  check(
    `${where}: the return tip opens alone (line on ${lines} line${lines > 1 ? "s" : ""})`,
    tips.length === 1 && !/Total locked balance/.test(tips[0] ?? ""),
    tips.join(" | ")
  )
  const broken = await tipProblems(page)
  check(
    `${where}: the return tip is a box inside the window`,
    broken.length === 0,
    broken.join("; ")
  )
  await shot(page, file)
  await unhover(page)
  // the locked total's number: its own tip, alone (the dashboard names it; the popup has none)
  const number = page.locator("div:has(> svg.lock) > [data-state]").first()
  if (await number.count()) {
    await number.hover()
    await page.waitForTimeout(500)
    const t2 = await openTips(page).allTextContents()
    check(`${where}: the locked number's tip opens alone`, t2.length <= 1, t2.join(" | "))
    await unhover(page)
  }
}

const dash = tab
for (const width of [1100, 1280, 1440]) {
  await dash.setViewportSize({ width, height: 900 })
  await dash.goto(url("dashboard.html#/portfolio/tokens/SILT"))
  await siltPage(dash, `dashboard ${width}`, `silt-page-${width}-return-tip`)
}
for (const width of [1100, 1440]) {
  await dash.setViewportSize({ width, height: 900 })
  for (const route of ["portfolio", "portfolio/tokens/SILT", "tx-history", "bittensor"]) {
    await dash.goto(url(`dashboard.html#/${route}`))
    await dash.waitForTimeout(6000)
    await sweep(dash, `dashboard ${width} #/${route}`)
  }
}

// the popup page is 400 px wide (entrypoints/popup/index.html), as Chrome opens it; at 360 the
// window crops its right edge, which tips must still stay inside
const pop = await ctx.newPage()
for (const width of [400, 360]) {
  await pop.setViewportSize({ width, height: 600 })
  await pop.goto(url("popup.html#/portfolio/tokens/SILT"))
  await siltPage(pop, `popup ${width}`, `popup-${width}-silt-return-tip`)
  for (const route of ["portfolio", "portfolio/tokens", "portfolio/tokens/SILT", "tx-history"]) {
    await pop.goto(url(`popup.html#/${route}`))
    await pop.waitForTimeout(6000)
    await sweep(pop, `popup ${width} #/${route}`)
  }
}
const failed = await finish()
process.exit(failed ? 1 : 0)
