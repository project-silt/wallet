// Every page of the wallet in several window sizes: nothing may be cut off or need scrolling sideways.
//
//   CHROMIUM=… EXT=dir SHOTS=dir node layout43.ts
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { chooseTestnet, openWallet, startNew } from "./wallet.ts"

const { ctx, url, shot, check, finish } = await openWallet("layout43")
ctx.setDefaultTimeout(30_000)
const tab = await ctx.newPage()
if (process.env.OLD) {
  const { PASSWORD } = await import("./wallet.ts")
  await tab.goto(url("onboarding.html"))
  await tab.getByTestId("onboarding-get-started-button").click()
  await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
  await tab.getByLabel("Repeat password").fill(PASSWORD)
  await tab.getByTestId("onboarding-password-confirm-button").click()
  await tab.getByTestId("onboarding-enter-talisman-button").click()
  await tab.waitForTimeout(2500)
  await tab.goto(url("dashboard.html#/accounts/add/derived"))
  await tab.getByPlaceholder("Choose a name").fill("My account")
  await tab.getByTestId("account-add-new-account-button").click()
  await tab.getByTestId("mnemonic-acknowledge-button").click()
  await tab.getByTestId("mnemonic-skip-verification-button").click()
  await tab.waitForTimeout(5000)
} else {
  await startNew(tab, url)
  await tab.getByTestId("onboarding-backup-later-button").click()
  await tab.waitForTimeout(5000)
  // 4.4: a new wallet is on mainnet; these pages are measured on the testnet, chosen as a person does
  if (process.env.TESTNET === "1") await chooseTestnet(tab, url)
}

/** What can't be seen: sideways scrolling, and boxes or words that end past the window or their parent. */
const problems = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = []
    // 4.4 (Lee): the subnet table keeps every column and scrolls sideways; trading44 checks it
    // its header and its rows are two scrollers kept in step, each around a 63rem-wide table
    const designed = (e: Element) =>
      /auto|scroll/.test(getComputedStyle(e).overflowX) &&
      [...e.children].some((c) => c.classList.contains("min-w-[63rem]"))
    const scrollers = [...document.querySelectorAll("*")].filter(designed)
    const name = (e: Element) =>
      `${e.tagName.toLowerCase()} "${(e.textContent ?? "").trim().slice(0, 30)}"`
    for (const e of document.querySelectorAll("*")) {
      const style = getComputedStyle(e)
      if (designed(e)) continue
      if (/auto|scroll/.test(style.overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth)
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
      if (scrollers.some((d) => d.contains(e))) continue
      for (let p: Element | null = e; p; p = p.parentElement) {
        const s = getComputedStyle(p)
        if (s.textOverflow === "ellipsis") ellipsis = true
        if (s.overflowX !== "visible") right = Math.min(right, p.getBoundingClientRect().right)
      }
      if (!ellipsis && r.right > right + 2)
        found.push(`cut off by ${Math.round(r.right - right)} px: ${name(e)}`)
    }
    return [...new Set(found)]
  })

const WIDE = [
  ["portfolio", "/portfolio/tokens"],
  ["asset", "/portfolio/tokens/SILT"],
  ["activity", "/tx-history"],
  ["subnets", "/bittensor/subnets"],
  ["subnet", "/bittensor/subnets/2"],
  ["general", "/settings/general"],
  ["appearance", "/settings/appearance"],
  ["accounts", "/settings/accounts"],
  ["phrases", "/settings/mnemonics"],
  ["address-book", "/settings/address-book"],
  ["sites", "/settings/connected-sites"],
  ["security", "/settings/security-privacy-settings"],
  ["password", "/settings/security-privacy-settings/change-password"],
  ["network", "/settings/network"],
  ["about", "/settings/about"],
  ["add", "/accounts/add"],
  ["add-import", "/accounts/add?methodType=import"],
  ["new", "/accounts/add/derived"],
  ["words", "/accounts/add/mnemonic"],
  ["mined", "/accounts/add/mined"],
  ["file", "/accounts/add/json"],
  ["watch", "/accounts/add/watched"],
] as const
// 640 x 400 is a 1280 x 800 window at 200% zoom
const SIZES = (process.env.SIZES ?? "1440x900,1280x720,1100x700,1024x640,900x600,768x600,640x400")
  .split(",")
  .map((s) => s.split("x").map(Number))
const shown = new Set((process.env.PAGES ?? "").split(",").filter(Boolean))
for (const [file, route] of WIDE) {
  if (shown.size && !shown.has(file)) continue
  await tab.setViewportSize({ width: 1440, height: 900 })
  await tab.goto(url("popup.html"))
  await tab.goto(url(`dashboard.html#${route}`))
  await tab.waitForTimeout(/subnet|portfolio|asset/.test(file) ? 7000 : 2500)
  for (const [width, height] of SIZES) {
    await tab.setViewportSize({ width, height })
    await tab.waitForTimeout(500)
    const list = await problems(tab)
    await shot(tab, `${file}-${width}`)
    check(`${file} at ${width} x ${height}`, !list.length, list.slice(0, 4).join("; "))
  }
}
// The tokens in every theme: a name stands there whole, in a small window too
if (!shown.size || shown.has("themes")) {
  for (const theme of ["Opal", "Lagoon", "Estuary"]) {
    await tab.setViewportSize({ width: 1280, height: 800 })
    await tab.goto(url("dashboard.html#/settings/appearance"))
    await tab.getByRole("button", { name: theme }).first().click()
    for (const [file, route] of [
      ["asset", "/portfolio/tokens/SILT"],
      ["portfolio", "/portfolio/tokens"],
    ]) {
      await tab.goto(url(`dashboard.html#${route}`))
      await tab.waitForTimeout(4000)
      for (const width of [640, 768, 900]) {
        await tab.setViewportSize({ width, height: 800 })
        await tab.waitForTimeout(500)
        const list = await problems(tab)
        const names = await tab.evaluate(() =>
          [...document.querySelectorAll("*")]
            .filter(
              (e) =>
                /^(SILT|Silt testnet|Silt network)$/.test(e.textContent?.trim() ?? "") &&
                (e as HTMLElement).offsetWidth
            )
            .map((e) => ({
              text: e.textContent?.trim(),
              cut: e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible",
            }))
        )
        await shot(tab, `${file}-${theme.toLowerCase()}-${width}`)
        const cut = names.filter((n) => n.cut).map((n) => `"${n.text}" is cut`)
        check(
          `${file} in ${theme} at ${width}: names whole`,
          names.some((n) => n.text === "SILT") && !list.length && !cut.length,
          [...list, ...cut].slice(0, 4).join("; ")
        )
      }
    }
  }
}
// the recovery words in Talisman's own window, when an account is added later
if (!shown.size || shown.has("modal")) {
  await tab.goto(url("dashboard.html#/accounts/add/derived"))
  await tab.getByPlaceholder("Choose a name").fill("Another")
  await tab.getByTestId("account-add-new-account-button").click()
  await tab.getByTestId("mnemonic-acknowledge-button").click()
  await tab.getByTestId("mnemonic-skip-verification-button").waitFor()
  for (const [width, height] of SIZES) {
    await tab.setViewportSize({ width, height })
    await tab.waitForTimeout(500)
    const list = await problems(tab)
    const skip = tab.getByTestId("mnemonic-skip-verification-button")
    await skip.scrollIntoViewIfNeeded()
    const b = await skip.boundingBox()
    await shot(tab, `modal-${width}`)
    check(
      `the words' window at ${width} x ${height}`,
      !list.length && !!b && b.y >= 0 && b.y + b.height <= height + 1,
      [...list.slice(0, 4), JSON.stringify(b)].join("; ")
    )
  }
}
for (const [file, route] of [
  ["popup", "/portfolio"],
  ["popup-activity", "/tx-history"],
  ["popup-about", "/learn-more"],
] as const) {
  if (shown.size && !shown.has(file)) continue
  await tab.setViewportSize({ width: 400, height: 600 })
  await tab.goto(url("dashboard.html"))
  await tab.goto(url(`popup.html#${route}`))
  await tab.waitForTimeout(5000)
  const list = await problems(tab)
  await shot(tab, file)
  check(`${file} at 400 x 600`, !list.length, list.slice(0, 4).join("; "))
}
const failed = await finish()
console.log(failed ? `\n${failed} FAILED` : "\nAll passed")
process.exit(failed ? 1 : 0)
