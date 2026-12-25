// 4.4.3: a whole Silt address never runs past the edge of its box (the siltapp issue, Dec 19). On
// the main screens, at a full page and the popup's size, it hovers every shortened address and
// account name, then measures every whole address on the page: tooltips, popovers and boxes. An
// address passes when it stays inside each box around it and inside the window. Testnet, reads
// only: it watches the throwaway funder, which has activity, stakes and orders.
//
//   CHROMIUM=… EXT=<unpacked build> [SHOTS=dir] node addrwrap443.ts
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { untilMainnetAccepted } from "./mainnet443.ts"
import { chooseTestnet, openWallet, PASSWORD } from "./wallet.ts"

const WATCHED = "5HF41WowF1uZbcvp4brmRiWmh9HMgM9QnSzHt7MqGR8RujCF"

const { ctx, tab, url, shot, check, finish } = await openWallet("addrwrap443")
await tab.setViewportSize({ width: 1280, height: 800 })
await tab.goto(url("onboarding.html"))
await tab.getByTestId("onboarding-watch-button").click()
await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
await tab.getByLabel("Repeat password").fill(PASSWORD)
await tab.getByTestId("onboarding-password-confirm-button").click()
await tab.waitForURL(/dashboard\.html#\/accounts\/add\/watched/, { timeout: 30_000 })
await tab.getByPlaceholder("Choose a name").fill("Funder")
await tab.getByPlaceholder("Enter a Silt address").fill(WATCHED)
await tab.getByRole("button", { name: "Add", exact: true }).click()
await tab.getByText("Account added").first().waitFor({ timeout: 30_000 })
await untilMainnetAccepted(tab)
await chooseTestnet(tab, url)

/** Every whole address on the page that sticks out of a box around it or out of the window. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const FULL = /5[1-9A-HJ-NP-Za-km-z]{47}/
    const out: string[] = []
    let seen = 0
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const m = n.textContent?.match(FULL)
      if (!m) continue
      const range = document.createRange()
      range.setStart(n, m.index ?? 0)
      range.setEnd(n, (m.index ?? 0) + m[0].length)
      const r = range.getBoundingClientRect()
      if (!r.width || !r.height) continue
      seen++
      const where = (e: Element) =>
        `${e.tagName.toLowerCase()}${e.getAttribute("data-testid") ? `[${e.getAttribute("data-testid")}]` : ""}.${String(e.className).split(" ").slice(0, 4).join(".")}`
      if (r.left < -1 || r.right > innerWidth + 1)
        out.push(`${m[0].slice(0, 6)}… past the window (${Math.round(r.right)} > ${innerWidth})`)
      for (let e = n.parentElement; e && e !== document.body; e = e.parentElement) {
        const b = e.getBoundingClientRect()
        const s = getComputedStyle(e)
        const clips = s.overflowX !== "visible"
        if (r.right > b.right + 1 || r.left < b.left - 1) {
          out.push(`${m[0].slice(0, 6)}… past ${where(e)} by ${Math.round(r.right - b.right)} px`)
          break
        }
        if (clips && e.scrollWidth > e.clientWidth + 1 && e.contains(n)) {
          out.push(`${m[0].slice(0, 6)}… cut off in ${where(e)}`)
          break
        }
      }
    }
    return { seen, out: [...new Set(out)] }
  })

const SHORT = /^(5\w{2,9}…\w{2,9}|Funder)$/
let hovered = 0
let whole = 0
const tips = new Set<string>()
const problems = new Map<string, string>()
const look = async (page: Page, name: string) => {
  await page.waitForTimeout(3000)
  const first = await measure(page)
  whole += first.seen
  for (const p of first.out) problems.set(`${name}: ${p}`, name)
  const targets = page.locator("span, div, button, a").filter({ hasText: SHORT })
  const count = Math.min(await targets.count(), 40)
  for (let i = 0; i < count; i++) {
    const t = targets.nth(i)
    if (!(await t.isVisible().catch(() => false))) continue
    if (!SHORT.test((await t.innerText().catch(() => "")).trim())) continue
    await t.hover({ timeout: 2000 }).catch(() => {})
    await page.waitForTimeout(400)
    hovered++
    const { seen, out: found } = await measure(page)
    whole += seen
    if (seen) tips.add(name)
    if (found.length) await shot(page, `${name}-hover-${i}`)
    for (const p of found) problems.set(`${name} (hover): ${p}`, name)
  }
  await page.mouse.move(1, 1)
  await shot(page, name)
}

const screens: [string, string][] = [
  ["portfolio", "#/portfolio"],
  ["silt", "#/portfolio/tokens/SILT"],
  ["activity", "#/activity"],
  ["address-book", "#/settings/address-book"],
  ["accounts", "#/settings/accounts"],
]
for (const [size, base] of [
  ["page", "dashboard.html"],
  ["popup", "popup.html"],
] as const) {
  await tab.setViewportSize(
    size === "popup" ? { width: 400, height: 600 } : { width: 1280, height: 800 }
  )
  for (const [name, hash] of screens) {
    if (size === "popup" && name !== "portfolio" && name !== "activity") continue
    await tab.goto(url(`${base}${hash}`))
    await tab.reload()
    await look(tab, `${size}-${name}`)
  }
  // an activity item's details
  await tab.goto(url(`${base}#/activity`))
  await tab.reload()
  await tab.waitForTimeout(4000)
  const item = tab
    .locator("[data-testid=activity-item], button:has-text('Send'), button:has-text('Stake')")
    .first()
  if (await item.count()) {
    await item.click().catch(() => {})
    await look(tab, `${size}-activity-details`)
    await tab.keyboard.press("Escape")
  }
  // Receive: the account's address
  await tab.goto(url(`${base}#/portfolio`))
  await tab.reload()
  await tab.waitForTimeout(3000)
  const receive = tab.getByRole("button", { name: "Receive" }).first()
  if (await receive.count()) {
    await receive.click().catch(() => {})
    await look(tab, `${size}-receive`)
    const funder = tab.getByText("Funder").last()
    if (await funder.count()) {
      await funder.click().catch(() => {})
      await look(tab, `${size}-receive-address`)
    }
    await tab.keyboard.press("Escape")
  }
}

// the measure itself: a whole address in a narrow box that doesn't wrap is found
await tab.evaluate((a) => {
  const d = document.createElement("div")
  d.id = "planted"
  d.style.cssText = "position:fixed;top:10px;left:10px;width:120px;border:1px solid red"
  d.textContent = a
  document.body.append(d)
}, WATCHED)
const planted = (await measure(tab)).out
check(
  "the measure finds a planted address that runs out of its box",
  planted.length > 0,
  planted[0]
)
await tab.evaluate(() => {
  const d = document.getElementById("planted")
  if (d) d.style.overflowWrap = "anywhere"
})
check("and passes it once it wraps", (await measure(tab)).out.length === 0)

console.log(
  `     hovered ${hovered} shortened addresses and names; whole addresses measured ${whole}`
)
console.log(`     whole addresses shown on hover in: ${[...tips].join(", ")}`)
for (const p of problems.keys()) console.log(`     ${p}`)
check("something was hovered", hovered > 5, String(hovered))
check("whole addresses were measured", whole > 5, String(whole))
check("no whole address runs past its box or the window", problems.size === 0, `${problems.size}`)
void ctx
process.exit((await finish()) ? 1 : 0)
