// 4.4.3 (Lee): importing recovery words shows no error while someone is still typing. It types
// phrases key by key, as a person does, and after every word checks the screen: a neutral count
// ("7 of 12 words", then "of 24"), no error, Import off with the count as its reason. A finished
// word that isn't on the list is named in a neutral note. "These words don't add up…" shows only
// at 12 or 24 words once the last one is finished, and a 12-word pause goes away when the typing
// goes on. Throwaway words; nothing is imported or sent.
//
//   CHROMIUM=… EXT=<unpacked build> [SHOTS=dir] node words443.ts
import { generateMnemonic } from "@scure/bip39"
import { wordlist } from "@scure/bip39/wordlists/english.js"
import { openWallet, startImport } from "./wallet.ts"

const NOT_A_SET = "These words don't add up to a valid set. Check the spelling and order."
const { ctx, url, shot, check, finish } = await openWallet("words443")
const welcome = await ctx.newPage()
await welcome.setViewportSize({ width: 1280, height: 800 })
await startImport(welcome, url)

const page = await ctx.newPage()
await page.setViewportSize({ width: 1280, height: 800 })
await page.goto(url("dashboard.html#/accounts/add/mnemonic"))
const box = page.getByPlaceholder("Enter your 24 recovery words")
const error = page.getByTestId("mnemonic-error-message")
const note = page.getByTestId("mnemonic-word-note")
const count = page.getByTestId("mnemonic-count")
const importButton = page.getByTestId("account-add-mnemonic-import-button")
const said = async () => (await error.innerText()).trim()
const clear = async () => {
  await box.fill("")
  await page.waitForTimeout(300)
}

// 1. a good phrase, word by word: never an error, the count goes up, Import waits for the end
const good = generateMnemonic(wordlist, 256).split(" ")
await box.click()
let quiet = true
let counted = true
let waited = true
for (let i = 0; i < good.length; i++) {
  await box.pressSequentially(good[i], { delay: 15 })
  if ((await said()) || (await note.count())) quiet = false
  if (i < good.length - 1) {
    await box.press("Space")
    const of = i + 1 > 12 ? 24 : 12
    const n = (await count.innerText()).trim()
    if (n !== `${i + 1} of ${of} words`) counted = false
    if (i === 6) check('after 7 words: "7 of 12 words"', n === "7 of 12 words", n)
    if (i === 12) check('after 13 words: "13 of 24 words"', n === "13 of 24 words", n)
    if (!(await importButton.isDisabled())) waited = false
    if (i === 6)
      check(
        "Import is off, with the count as its reason",
        (await importButton.getAttribute("title")) === "7 of 12 words",
        String(await importButton.getAttribute("title"))
      )
    if ((await said()) || (await note.count())) quiet = false
  }
}
check("no error or note at any word while typing", quiet)
check("the count after every word", counted)
check("Import stays off until the last word", waited)
await page.waitForTimeout(2500)
check("at the end: no error", !(await said()), await said())
check("and Import is on", !(await importButton.isDisabled()))
await shot(page, "1-good")

// 2. a finished word that isn't on the list: named, neutral; the word being typed isn't
await clear()
await box.pressSequentially("abandon abandn", { delay: 15 })
check("a word still being typed isn't named", (await note.count()) === 0)
await box.press("Space")
await note.waitFor({ timeout: 3000 }).catch(() => {})
const noteText = (await note.count()) ? (await note.innerText()).trim() : ""
check(
  "a finished unknown word is named",
  noteText === "'abandn' isn't a recovery word. Check the spelling.",
  noteText
)
check(
  "in a neutral tone, not the warning colour",
  !(await note.getAttribute("class"))?.includes("alert")
)
check("and no set error", !(await said()))
await shot(page, "2-unknown-word")

// 3. 24 known words that don't add up: nothing until the 24th is finished, then the set error
await clear()
const bad = Array(24).fill("abandon")
let early = false
for (let i = 0; i < 24; i++) {
  await box.pressSequentially(bad[i], { delay: 10 })
  if (await said()) early = true
  if (i < 23) await box.press("Space")
}
check("24 words that don't add up: nothing while the last is typed", !early)
await box.press("Space")
await page.waitForTimeout(800)
check("then: the set error", (await said()) === NOT_A_SET, await said())
check("Import stays off", await importButton.isDisabled())
await shot(page, "3-bad-set")

// 4. 12 words that don't add up: said after a pause, gone when the typing goes on to 24
await clear()
await box.pressSequentially(Array(12).fill("abandon").join(" "), { delay: 10 })
await box.press("Space")
await page.waitForTimeout(400)
check("12 words and a space: no error yet", !(await said()))
await page.waitForTimeout(2200)
check("after a pause: the set error", (await said()) === NOT_A_SET, await said())
await box.pressSequentially("aban", { delay: 10 })
await page.waitForTimeout(300)
check("typing on: the error is gone", !(await said()), await said())
check('and the count says "13 of 24 words"', (await count.innerText()).trim() === "13 of 24 words")
await shot(page, "4-twelve")

process.exit((await finish()) ? 1 : 0)
