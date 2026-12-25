// Backing up recovery words from Settings, after "Back up later" (Lee's 4.4.0 report): create an
// account, back up later, then Settings → Recovery words → Back up → password → click the words.
// The checkbox must answer a click on its square at once, and save; Verify must work once the
// words are shown, without the checkbox; passing Verify marks the words backed up. Every theme
// and both balance-card choices, at a laptop and a small window. Signs nothing; no network.
//
//   CHROMIUM=… [EXT=dir] [SHOTS=dir] node backup441.ts
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { openWallet, PASSWORD, startNew } from "./wallet.ts"

const RUNS: { theme: string; card: string; size: [number, number]; verify: boolean }[] = [
  { theme: "Estuary", card: "Artwork", size: [1280, 800], verify: true },
  { theme: "Opal", card: "Artwork", size: [1280, 800], verify: false },
  { theme: "Lagoon", card: "Artwork", size: [1000, 560], verify: false },
  { theme: "Estuary", card: "Gradient only", size: [1000, 560], verify: true },
]

const confirmed = (page: Page) =>
  page.evaluate(async () => {
    const k = (await chrome.storage.local.get("keyring")).keyring as {
      mnemonics: { confirmed: boolean }[]
    }
    return k.mnemonics.map((m) => m.confirmed)
  })

let failed = 0
for (const run of RUNS) {
  const tag = `${run.theme}, ${run.card}, ${run.size.join("x")}`
  console.log(`---- ${tag}`)
  const w = await openWallet(`backup441-${RUNS.indexOf(run)}`)
  const { tab: page, url, check, finish } = w
  const shot = (name: string) => w.shot(page, `${RUNS.indexOf(run)}-${name}`)
  await page.setViewportSize({ width: run.size[0], height: run.size[1] })

  // a new account, words not backed up
  await startNew(page, url)
  await page.locator("div:has(> span > .notranslate) > button").click()
  const words = (await page.locator("span.notranslate").allInnerTexts()).map((t) => t.trim())
  await page.getByTestId("onboarding-backup-later-button").click()
  await page.waitForURL(/dashboard\.html#\/portfolio/)
  check("backed up later: not backed up", (await confirmed(page)).join() === "false")

  await page.goto(url("dashboard.html#/settings/appearance"))
  await page.getByText(run.theme, { exact: true }).first().click()
  await page.getByText(run.card, { exact: true }).first().click()

  // Settings → Recovery words → Back up → password
  await page.goto(url("dashboard.html#/settings/mnemonics"))
  await page.getByRole("button", { name: "Back up", exact: true }).first().click()
  await page.getByRole("button", { name: "Acknowledge and continue" }).click()
  await page.locator("input[type=password]").last().fill(PASSWORD)
  await page.getByRole("button", { name: "Show recovery words" }).click()

  const hint = page.getByTestId("mnemonic-reveal-hint")
  const box = page.getByTestId("backup-confirm-checkbox")
  const verify = page.getByRole("button", { name: "Verify recovery words" })
  await hint.waitFor()
  check(
    'the blur says "Click to show your words"',
    (await hint.innerText()).trim() === "Click to show your words"
  )
  check(
    "before the words show: no checkbox, no Verify",
    (await box.isDisabled()) && (await verify.isDisabled())
  )
  await shot("1-hidden")

  // click the words so they show
  await hint.click()
  check("the words show", (await hint.count()) === 0)
  const ready = await page
    .getByRole("button", { name: "Verify recovery words", disabled: false })
    .waitFor({ timeout: 2000 })
    .then(
      () => true,
      () => false
    )
  check("then Verify works, without the checkbox", ready)
  await shot("2-shown")

  // the checkbox, clicked on its square with the mouse, as a person does
  const square = await box.boundingBox()
  const at = square ? [square.x + square.width / 2, square.y + square.height / 2] : [0, 0]
  const top = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.getAttribute("data-testid") ?? "something else",
    at
  )
  check("nothing covers the checkbox", top === "backup-confirm-checkbox", top)
  await page.mouse.click(at[0], at[1])
  check("the checkbox answers the click at once", await box.isChecked())
  let saved = false
  for (let i = 0; i < 20 && !saved; i++) {
    saved = (await confirmed(page)).join() === "true"
    if (!saved) await page.waitForTimeout(250)
  }
  check("and the wallet saves it: backed up", saved)
  await shot("3-checked")
  await page.mouse.click(at[0], at[1])
  await page.waitForTimeout(1000)
  check(
    "a second click takes it back",
    !(await box.isChecked()) && (await confirmed(page)).join() === "false"
  )

  if (run.verify) {
    // Verify, with the checkbox left empty: put the words back in order
    await verify.click()
    const options = page.locator("button:not([data-testid=word-slot]):has(> span.notranslate)")
    await options.first().waitFor()
    for (const word of words) {
      await options
        .filter({ hasText: new RegExp(`^${word}$`) })
        .and(page.locator(":enabled"))
        .first()
        .click()
    }
    await shot("4-verify")
    await page.getByRole("button", { name: "Verify recovery words" }).click()
    await page.getByText("Verification successful").waitFor({ timeout: 20_000 })
    check("passing Verify: successful", true)
    check("and it marks the words backed up", (await confirmed(page)).join() === "true")
    await page.getByRole("button", { name: "Done" }).click()
    await page.goto(url("dashboard.html#/settings/mnemonics"))
    await page.getByText("My account").first().waitFor()
    check(
      "Settings no longer counts them as not backed up",
      !(await page.locator("body").innerText()).includes("not backed up yet")
    )
    await shot("5-done")
  }
  const f = await finish()
  failed += f
}
console.log(failed ? `\n${failed} FAILED` : "\nall backup checks passed")
process.exit(failed ? 1 : 0)
