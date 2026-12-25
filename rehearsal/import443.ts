// 4.4.3's import (Lee, Dec 19): fewer steps, a clear choice between recovery words and a mining
// account, and the balance preview explained. Onboarding's Import goes from the password straight
// to the form, whose top is the choice; the Add account menu shows the two ways side by side; the
// preview says what its number is, that nothing moves, and where else to look when it's empty.
// Reads only: fresh words, never used, so nothing is sent and nothing is on chain.
//
//   CHROMIUM=… SILT_CORE_NODE=… [EP=wss://testnet-rpc.siltnetwork.org] [SHOTS=dir] node import443.ts
import { CryptoType, Keypair } from "./devtx.ts"
import { chooseTestnet, openWallet, PASSWORD } from "./wallet.ts"

const { ctx, tab, url, shot, check, finish } = await openWallet("import443")
const page = tab
await page.setViewportSize({ width: 1280, height: 800 })
const addressOf = (words: string) =>
  Keypair.fromMnemonic(words, CryptoType.MlDsa65Fixed).ss58Address
const visible = (p: Promise<unknown>) =>
  p.then(
    () => true,
    () => false
  )

// ---- onboarding: Welcome → password → the form (3 screens) ----
let screens = 1
await page.goto(url("onboarding.html"))
await page.getByTestId("onboarding-import-wallet-button").click()
screens++
await page.getByLabel("Password", { exact: true }).fill(PASSWORD)
await page.getByLabel("Repeat password").fill(PASSWORD)
await page.getByTestId("onboarding-password-confirm-button").click()
await page.waitForURL(/dashboard\.html#\/accounts\/add\//, { timeout: 30_000 })
screens++
check(
  "after the password: straight to the recovery-words form, no Add account menu",
  /#\/accounts\/add\/mnemonic\?onboarded$/.test(page.url()),
  page.url()
)
if (/testnet/.test(process.env.EP ?? "")) {
  const settings = await ctx.newPage()
  await chooseTestnet(settings, url)
  await settings.close()
  await page.reload()
}

const choice = page.getByTestId("import-choice")
await choice.waitFor()
const radios = choice.getByRole("radio")
check("the choice: two ways in", (await radios.count()) === 2)
check(
  "Recovery words is chosen",
  (await page.getByTestId("import-choice-words").getAttribute("aria-checked")) === "true" &&
    (await page.getByTestId("import-choice-mined").getAttribute("aria-checked")) === "false"
)
const choiceText = await choice.innerText()
check(
  "each says who it is for",
  choiceText.includes("For an account made in Silt Wallet") &&
    choiceText.includes("Have SILT from mining?") &&
    choiceText.includes("the first Silt chain"),
  choiceText.replace(/\n/g, " | ")
)
check("and the watch-only way in", await page.getByTestId("import-choice-watch").isVisible())
check(
  "the miners' words appear once on the screen",
  (await page.getByText("Have SILT from mining?").count()) === 1
)
const name = page.getByPlaceholder("Choose a name")
check(
  "the name starts filled in",
  (await name.inputValue()) === "My account",
  await name.inputValue()
)
await shot(page, "1-onboarding-form")

// ---- the preview of fresh words, explained ----
const words = Keypair.generateMnemonic(24) as string
await page.getByPlaceholder("Enter your 24 recovery words").fill(words)
const found = page.getByTestId("phrase-account")
await found.waitFor()
await page.getByText("Looking it up…").first().waitFor({ state: "detached", timeout: 60_000 })
check("the account of those words", (await found.innerText()).includes(addressOf(words)))
// the lookup polls (6 s): a first read right after the network switch may fail and come again
const balanceEl = page.getByTestId("phrase-account-balance")
const firstRead = await balanceEl.innerText()
await visible(balanceEl.filter({ hasText: /Not used on|SILT on/ }).waitFor({ timeout: 30_000 }))
const balance = await balanceEl.innerText()
if (firstRead !== balance) console.log(`note: first read "${firstRead}", then "${balance}"`)
check("fresh words: not used", /^Not used on /.test(balance), balance)
const note = await page.getByTestId("phrase-account-note").innerText()
check(
  "the preview says what the number is",
  /This is the account these words open, and what it holds on .+, read from the network just now\./.test(
    note
  ),
  note.replace(/\n/g, " | ")
)
check(
  "and that nothing moves",
  note.includes("Importing only adds its key to this wallet. Nothing is sent or moved.")
)
check("empty: it points to the mining account", note.includes("Choose Mining account above."))
check("still no button inside the preview", (await found.getByRole("button").count()) === 0)
check(
  "the import is open with only the words typed",
  await page.getByTestId("account-add-mnemonic-import-button").isEnabled()
)
await shot(page, "2-preview-explained")

// ---- switching to the mining account: its own form, empty ----
await page.getByTestId("import-choice-mined").click()
await page.getByText("Add your mining account").waitFor()
check("Mining account: its own address", /#\/accounts\/add\/mined$/.test(page.url()), page.url())
check(
  "now Mining account is chosen",
  (await page.getByTestId("import-choice-mined").getAttribute("aria-checked")) === "true"
)
check(
  "the typed words aren't carried along",
  (await page.getByPlaceholder("Enter your 24 recovery words").inputValue()) === ""
)
check("its name starts as Mining account", (await name.inputValue()) === "Mining account")
check("the key-file way is there", await page.getByTestId("key-file-link").isVisible())
check(
  "and the backup-file way",
  await page.getByText("Have a backup file instead? Open it").isVisible()
)
await page.getByPlaceholder("Enter your 24 recovery words").fill(words)
await found.waitFor()
await page.getByText("Looking it up…").first().waitFor({ state: "detached", timeout: 60_000 })
const minedNote = await page.getByTestId("phrase-account-note").innerText()
check(
  "the mining preview says it is the mining account",
  minedNote.includes("This is the mining account these words open"),
  minedNote.replace(/\n/g, " | ")
)
check(
  "a different address from the usual account",
  !(await found.innerText()).includes(addressOf(words))
)
await shot(page, "3-mining-form")

// ---- back to recovery words and import: three screens in all ----
await page.getByTestId("import-choice-words").click()
await page.getByText("Import recovery words").waitFor()
await page.getByPlaceholder("Enter your 24 recovery words").fill(words)
await found.waitFor()
await page.getByTestId("account-add-mnemonic-import-button").click()
await page.waitForURL(/#\/portfolio/, { timeout: 30_000 })
const stored = await page.evaluate(
  async () =>
    (
      (await chrome.storage.local.get("keyring")).keyring as {
        accounts: { address: string; name?: string }[]
      }
    ).accounts
)
check(
  "imported: one account, the one of those words",
  stored.length === 1 && stored[0].address === addressOf(words),
  JSON.stringify(stored.map((a) => a.address))
)
check(
  "named My account without typing a name",
  await visible(page.getByText("My account", { exact: true }).first().waitFor({ timeout: 10_000 }))
)
check("onboarding import: 3 screens (Welcome, password, form)", screens === 3, `${screens}`)
await shot(page, "4-imported")

// ---- the Add account menu: the two ways side by side ----
await page.goto(url("dashboard.html#/accounts/add?methodType=import"))
const wordsCard = page.getByTestId("import-method-words")
await wordsCard.waitFor()
const minedCard = page.getByTestId("import-method-mined")
check("menu: Recovery words card", (await wordsCard.innerText()).startsWith("Recovery words"))
check("menu: Mining account card", (await minedCard.innerText()).startsWith("Mining account"))
check(
  "menu: the miners' words once",
  (await page.getByText("Have SILT from mining?").count()) === 1
)
await page.waitForTimeout(1500)
await shot(page, "5-menu")
await minedCard.click()
check(
  "menu → Mining account: the mining form",
  await visible(page.getByText("Add your mining account").waitFor({ timeout: 10_000 }))
)
check(
  "a second import's name doesn't repeat My account",
  (await name.inputValue()) === "Mining account"
)
await page.getByTestId("import-choice-words").click()
await page.getByText("Import recovery words").waitFor()
check("and My account is taken now", (await name.inputValue()) === "My account 2")

// ---- just watching ----
await page.getByTestId("import-choice-watch").click()
check(
  "Just watch an address: the watch form",
  await visible(page.waitForURL(/#\/accounts\/add\/watched/, { timeout: 10_000 }))
)

const failed = await finish()
console.log(failed ? `FAILED ${failed}` : "ALL PASSED")
process.exit(failed ? 1 : 0)
