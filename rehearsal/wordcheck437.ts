// 4.3.7: the recovery-word check forgives a mistake (asked for by Lee, Dec 15). A wrong word is taken
// out again by tapping it, a placed word too, and Undo takes out the last one; the words still have
// to be in the right order before Verify, and they go nowhere else: not to storage, not to the
// clipboard. Nothing is sent.
//
//   CHROMIUM=… EXT=dir SILT_CORE_NODE=dir SHOTS=dir node wordcheck437.ts
import { wordlist } from "@scure/bip39/wordlists/english.js"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { openWallet, PASSWORD } from "./wallet.ts"

const { ctx, url, shot, check, finish } = await openWallet("wordcheck437")
ctx.setDefaultTimeout(30_000)
const page = await ctx.newPage()
await page.setViewportSize({ width: 1280, height: 800 })

const storage = (p: Page) =>
  p.evaluate(async () => {
    const { local, session } = (globalThis as any).chrome.storage
    return JSON.stringify([await local.get(null), await session.get(null), { ...localStorage }])
  })
const confirmed = async () =>
  (JSON.parse(await storage(page))[0].keyring?.mnemonics ?? []).map(
    (m: { confirmed: boolean }) => m.confirmed
  )

await page.goto(url("onboarding.html"))
await page.getByTestId("onboarding-new-wallet-button").click()
await page.locator("input[type=password]").nth(0).fill(PASSWORD)
await page.locator("input[type=password]").nth(1).fill(PASSWORD)
await page.getByTestId("onboarding-password-confirm-button").click()
const next = page.getByTestId("onboarding-verify-button")
await next.waitFor()
await page.locator("div:has(> span > .notranslate) > button").click()
await page.mouse.move(5, 5)
const list = (await page.locator("span.notranslate").allInnerTexts()).map((w) => w.trim())
check("24 words shown", list.length === 24 && list.every(Boolean))

// no copy may happen from here on
await page.evaluate(() => {
  ;(globalThis as any).copies = 0
  navigator.clipboard.writeText = () => {
    ;(globalThis as any).copies++
    return Promise.resolve()
  }
})
await next.click()
const verify = page.getByRole("button", { name: "Verify recovery words" })
await verify.waitFor()
await page.getByText("To take a word out again, tap it.").waitFor()
check("the page says a word can be taken out", true)

const options = page.locator("button:has(> .notranslate)")
const undo = page.getByTestId("word-undo")
const slot = (n: number) => page.getByRole("button", { name: `Take out word ${n}`, exact: true })
const placed = async () => {
  const out: number[] = []
  for (let n = 1; n <= 24; n++) if (await slot(n).count()) out.push(n)
  return out
}
const choose = async (word: string) => {
  const texts = (await options.allInnerTexts()).map((t) => t.trim())
  const enabled = await options.evaluateAll((l) => l.map((b) => !(b as any).disabled))
  const i = texts.findIndex((t, k) => t === word && enabled[k])
  if (i < 0) throw new Error(`no free option "${word}"`)
  await options.nth(i).click()
}
const decoy = async () => {
  const texts = (await options.allInnerTexts()).map((t) => t.trim())
  return texts.find((t) => !list.includes(t)) as string
}
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, k) => a + k)

check("Undo can't be pressed before a word is placed", await undo.isDisabled())
for (const n of range(1, 12)) await choose(list[n - 1])
check("12 words placed", String(await placed()) === String(range(1, 12)))

// a wrong word at 13, as Lee had
const wrong = await decoy()
await choose(wrong)
const thirteen = slot(13)
check("the wrong word shows in slot 13", (await thirteen.innerText()).includes(wrong))
check("…and Verify stays closed", await verify.isDisabled())
await shot(page, "1-wrong-13")
await thirteen.click()
check("tapping it takes it out: slot 13 is empty", !(await slot(13).count()))
check(
  "…and the word can be chosen again",
  !(await options.getByText(wrong, { exact: true }).first().isDisabled())
)
check("…the 12 placed stay", String(await placed()) === String(range(1, 12)))
await shot(page, "2-taken-out")

// Undo: the last placed word comes out
await undo.click()
check("Undo takes out word 12", String(await placed()) === String(range(1, 11)))
await choose(list[11])

// a wrong word, then Undo takes out that wrong word, not a placed one
await choose(await decoy())
check("a wrong word in 13 again", (await slot(13).count()) === 1)
await undo.click()
check("Undo takes out the wrong word first", String(await placed()) === String(range(1, 12)))

// tapping a placed word in the middle: that slot is filled next
for (const n of range(13, 20)) await choose(list[n - 1])
await slot(5).click()
check(
  "tapping word 5 empties slot 5",
  String(await placed()) === String([...range(1, 4), ...range(6, 20)])
)
await shot(page, "3-five-out")
const other = list.find((w, k) => k !== 4 && k >= 20 && w !== list[4])
if (other) {
  await choose(other)
  check(
    "only word 5 fits slot 5: another is shown as wrong",
    (await slot(5).innerText()).includes(other)
  )
  await slot(5).click()
}
await choose(list[4])
check("word 5 goes back in", String(await placed()) === String(range(1, 20)))

for (const n of range(21, 24)) await choose(list[n - 1])
check("all 24 in order: Verify opens", await verify.isEnabled())
// every word of the list fits its slot (4.3.6 ran "mushroom" past the edge), in a wide window and a narrow one
for (const width of [1280, 800]) {
  await page.setViewportSize({ width, height: 800 })
  const r = await page.evaluate((all) => {
    const slot = [...document.querySelectorAll("span.notranslate")].find((s) =>
      s.parentElement?.textContent?.startsWith("24.")
    ) as HTMLElement
    const box = slot.parentElement?.parentElement as HTMLElement
    const own = slot.textContent
    const over = all.filter((w) => {
      slot.textContent = w
      return box.scrollWidth > box.clientWidth
    })
    slot.textContent = own
    return over
  }, wordlist)
  check(
    `at ${width} px, all ${wordlist.length} words fit their slot`,
    r.length === 0,
    r.slice(0, 5).join(" ")
  )
}
await page.setViewportSize({ width: 1280, height: 800 })
await undo.click()
check("Undo after the last: Verify closes again", await verify.isDisabled())
await choose(list[23])
check("…and opens again", await verify.isEnabled())
await shot(page, "4-complete")

const all = await storage(page)
check(
  "the words are not stored in the clear",
  !all.includes(list.slice(0, 3).join(" ")) && !all.includes(list.slice(12, 15).join(" "))
)
check("nothing was copied", (await page.evaluate(() => (globalThis as any).copies)) === 0)
check("not backed up before Verify", String(await confirmed()) === "false")
await verify.click()
await page.waitForURL(/dashboard\.html#\/portfolio/)
check("Verify: marked as backed up", String(await confirmed()) === "true")
await shot(page, "5-portfolio")

process.exit((await finish()) ? 1 : 0)
