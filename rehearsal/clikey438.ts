// A mining account made with the command-line tools (siltcli wallet create / silt-wallet
// keygen-encrypted: wallet.key, "SILTML31") in Silt Wallet, through Import → "Have SILT from
// mining?" → "Have a backup file instead? Open it". The key file itself is refused; the file
// scripts/silt-cli-key-to-backup.mjs makes from it opens and imports as the same address.
// Throwaway keys only. Headless. Nothing is sent.
//
//   CHROMIUM=… EXT=dir SHOTS=dir CLI_KEY=wallet.key BACKUP=converted.json \
//     BACKUP_PASSWORD=… EXPECT=5… node clikey438.ts
import { copyFileSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { openWallet, startImport } from "./wallet.ts"

const need = (name: string): string => {
  const value = process.env[name]
  if (!value) {
    console.error(`set ${name}`)
    process.exit(2)
  }
  return value
}
const [cliKey, backup, password, expect] = ["CLI_KEY", "BACKUP", "BACKUP_PASSWORD", "EXPECT"].map(
  need
)

const wallet = await openWallet("clikey438")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)

const first = await ctx.newPage()
await first.setViewportSize({ width: 1280, height: 800 })
await startImport(first, url)

/** Import → Have SILT from mining? → Have a backup file instead? */
const backupScreen = async () => {
  const page = await ctx.newPage()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(url("dashboard.html#/accounts/add/mnemonic"))
  await page.getByText("Have SILT from mining?").click()
  await page.getByText("Have a backup file instead? Open it").click()
  await page.getByText("Silt backup file").waitFor()
  return page
}
const give = async (page: Page, file: string) => {
  await page.locator("input[type=file]").setInputFiles(file)
  await page.waitForTimeout(1500)
}
const unlockShown = (page: Page) => page.getByPlaceholder("Enter password").isVisible()

// 1. The key file as siltcli wrote it, and the same bytes named .json: refused.
{
  const page = await backupScreen()
  await give(page, cliKey)
  check("the siltcli key file itself is not opened", !(await unlockShown(page)))
  await shot(page, "1-cli-key")
  const renamed = `${mkdtempSync(`${tmpdir()}/clikey-`)}/wallet.json`
  copyFileSync(cliKey, renamed)
  await give(page, renamed)
  check(
    "nor the same bytes named .json: 'File not supported'",
    !(await unlockShown(page)) && (await page.getByText("File not supported").isVisible())
  )
  await shot(page, "2-cli-key-as-json")
  await page.close()
}

// 2. The converted file: wrong password refused, right one shows the address, import adds it.
{
  const page = await backupScreen()
  await give(page, backup)
  check("the converted file asks for its password", await unlockShown(page))
  await page.getByPlaceholder("Enter password").fill("not-the-backup-password")
  await page.getByRole("button", { name: "Unlock backup file" }).click()
  await page.waitForTimeout(4000)
  const body = await page.locator("body").innerText()
  check(
    "a wrong password is refused",
    /Incorrect password/i.test(body),
    body.match(/Incorrect[^\n]*/)?.[0] ?? ""
  )
  await page.getByPlaceholder("Enter password").fill(password)
  await page.getByRole("button", { name: "Unlock backup file" }).click()
  await page.getByRole("button", { name: "Import", exact: true }).waitFor({ timeout: 60_000 })
  await page.waitForTimeout(1500)
  await shot(page, "3-unlocked")
  const shown = await page.locator("body").innerText()
  check(
    "unlocked, it names the account 'Mined SILT' at the key's own address",
    shown.includes("Mined SILT") &&
      (shown.includes(expect) ||
        (shown.includes(expect.slice(0, 5)) && shown.includes(expect.slice(-5)))),
    expect
  )
  await page.getByRole("button", { name: "Import", exact: true }).click()
  await page.waitForTimeout(5000)
  await shot(page, "4-imported")
  const stored = await page.evaluate(async () =>
    JSON.stringify(await (globalThis as any).chrome.storage.local.get(null))
  )
  check("the wallet now holds that account", stored.includes(expect), expect)
  check("as a mining-account (legacy ML-DSA-65) key", /silt-legacy-mldsa65/.test(stored))
  check("the backup password is not stored", !stored.includes(password))
  await page.close()
}

// 3. The account in the wallet's own list, with that address.
{
  const page = await ctx.newPage()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(url("dashboard.html#/settings/accounts"))
  await page.waitForTimeout(4000)
  await shot(page, "5-accounts")
  check("listed in Manage accounts as Mined SILT", (await page.getByText("Mined SILT").count()) > 0)
  await page.close()
}

process.exit((await finish()) ? 1 : 0)
