// The Silt v1 move in the 4.2 screens (audit AC-1): the same 24 words hold a v1 and a v2 account.
// 1. v1 words: the form finds the account the chain knows, shows its full address and adds it;
// 2. the 3.x backup file adds the same address; a wrong password and a damaged file say so;
// 3. words the chain doesn't know: nothing is imported until the user chooses.
//
// Uses the public v1 test account (seed 0x01..0x20), or V1_WORDS.
//   EP=wss://testnet-rpc.siltnetwork.org CHROMIUM=… SHOTS=<folder> node v1-move42.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import {
  entropyToMnemonic,
  mnemonicToEntropy,
} from "../apps/extension/node_modules/@scure/bip39/index.js"
import { wordlist } from "../apps/extension/node_modules/@scure/bip39/wordlists/english.js"
import { legacyAddress, sealLegacyBackup } from "../apps/extension/src/core/silt/legacy.ts"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { CryptoType, client, Keypair } from "./devtx.ts"
import { accountOnChain } from "./lib/reads.ts"
import { openWallet, PASSWORD } from "./wallet.ts"

const V1_WORDS =
  process.env.V1_WORDS ??
  entropyToMnemonic(
    Uint8Array.from({ length: 32 }, (_, i) => i + 1),
    wordlist
  )
const seed = mnemonicToEntropy(V1_WORDS, wordlist)
const V1_ADDRESS = legacyAddress(seed)
// A file exported by a real Silt Wallet 3.x for the same account, or one sealed by our own code.
const real = process.env.V1_BACKUP
const V1_BACKUP_PASSWORD = process.env.V1_BACKUP_PASSWORD ?? "a-3.x-backup-password"
const backup = real
  ? JSON.parse(readFileSync(real, "utf8"))
  : await sealLegacyBackup(seed, V1_BACKUP_PASSWORD)
console.log(
  `     the backup file is ${real ? "from Silt Wallet 3.x" : "sealed by this wallet's code"}`
)
const files = process.env.SHOTS ?? "."
mkdirSync(files, { recursive: true })

const wallet = await openWallet("v1-move42")
const { ctx, tab: first, url, check, shot, finish } = wallet
const v2Of = (words: string): string =>
  Keypair.fromMnemonic(words, CryptoType.MlDsa65Fixed).ss58Address
const known = await accountOnChain(client, V1_ADDRESS)
const other = await accountOnChain(client, v2Of(V1_WORDS))
console.log(`     v1 on chain: ${known.isUsed} (${known.silt} grains); v2: ${other.isUsed}`)

await first.setViewportSize({ width: 1280, height: 800 })
await first.goto(url("onboarding.html"))
await first.getByTestId("onboarding-import-wallet-button").click()
await first.getByLabel("Password", { exact: true }).fill("1234567")
await first.getByLabel("Repeat password").fill("1234567")
await first.waitForTimeout(500)
check(
  "AC-3: 7 characters aren't enough",
  await first.getByTestId("onboarding-password-confirm-button").isDisabled()
)
await first.getByLabel("Password", { exact: true }).fill(PASSWORD)
await first.getByLabel("Repeat password").fill(PASSWORD)
await first.getByTestId("onboarding-password-confirm-button").click()
await first.getByText("Recovery words", { exact: true }).last().waitFor()

const tab: Page = await ctx.newPage()
await tab.setViewportSize({ width: 1440, height: 1000 })
const stored = async () =>
  JSON.stringify(await tab.evaluate(() => (globalThis as any).chrome.storage.local.get(null)))
const has = async (address: string) => (await stored()).includes(`"address":"${address}"`)
const importButton = tab.getByTestId("account-add-mnemonic-import-button")
const typeWords = async (name: string, words: string, page = "mnemonic") => {
  await tab.goto(url("dashboard.html#/accounts/add"))
  await tab.goto(url(`dashboard.html#/accounts/add/${page}`))
  await tab.getByPlaceholder("Choose a name").fill(name)
  await tab.getByPlaceholder("Enter your 24 recovery words").fill(words)
  await tab.getByTestId("phrase-account").waitFor()
  await tab.getByText("Looking it up…").first().waitFor({ state: "detached", timeout: 60_000 })
  await tab.waitForTimeout(1000)
}

// ---- 1. words the chain doesn't know ----
const fresh: string = Keypair.generateMnemonic(24)
await typeWords("New words", fresh)
await shot(tab, "v1-01-unknown-words")
check("the current account, with its full address", (await tab.getByText(v2Of(fresh)).count()) > 0)
check("…and it can be imported", await importButton.isEnabled())

// ---- 2. the v1 words ----
await typeWords("Usual way", V1_WORDS)
check(
  "the usual import takes the current account",
  (await tab.getByText(v2Of(V1_WORDS)).count()) > 0
)
await typeWords("My mined SILT", V1_WORDS, "mined")
check("…with its full address", (await tab.getByText(V1_ADDRESS).count()) > 0)
await shot(tab, "v1-02-v1-words")
await importButton.click()
await tab.getByText("Account imported").waitFor({ timeout: 30_000 })
await tab.waitForTimeout(5000)
check("…the v1 address is in the wallet", await has(V1_ADDRESS))
check("…the other one isn't", !(await has(v2Of(V1_WORDS))))
await shot(tab, "v1-03-imported")
await typeWords("Again", V1_WORDS, "mined")
check("the same account can't be added twice", await importButton.isDisabled())
check("…and says so", (await tab.getByText("Account already exists").count()) === 1)

// ---- 3. the backup file ----
const damaged = `${files}/damaged-backup.json`
const V1_BACKUP = `${files}/v1-backup.json`
writeFileSync(damaged, JSON.stringify({ ...backup, kdf: { ...backup.kdf, iterations: 1 } }))
writeFileSync(V1_BACKUP, JSON.stringify(backup))
const openFile = async (file: string, password: string) => {
  await tab.goto(url("dashboard.html#/accounts/add"))
  await tab.goto(url("dashboard.html#/accounts/add/json"))
  await tab.locator("input[type=file]").setInputFiles(file)
  await tab.getByPlaceholder("Enter password").fill(password)
  await tab.getByRole("button", { name: "Unlock backup file" }).click()
}
await openFile(damaged, V1_BACKUP_PASSWORD)
await tab.getByText("Select a Silt backup file.").waitFor()
check("AC-4: an unsupported file isn't called a wrong password", true)
await openFile(V1_BACKUP, "not-the-right-password")
await tab.getByText("Incorrect password or damaged wallet backup.").waitFor()
check("AC-4: a wrong password says so", true)
await shot(tab, "v1-04-wrong-password")
await openFile(V1_BACKUP, V1_BACKUP_PASSWORD)
await tab.getByText("All accounts included in this file already exist").waitFor({ timeout: 30_000 })
check("the 3.x file holds the same account", true)
await shot(tab, "v1-05-file")

process.exit((await finish()) ? 1 : 0)
