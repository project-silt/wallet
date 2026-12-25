// 4.4: subnet developer mode. Off (the default): no "Register a subnet" on the subnets page, no
// Subnet tools in the settings, and its address goes back to General. On, from Settings → General:
// Settings → Subnet tools registers a subnet through the same form, lists the account's hotkeys,
// looks one up with its weights, and shows a subnet's emissions split, each checked against the
// chain. Reads only: the throwaway account is never funded and nothing is signed.
//
//   CHROMIUM=… EP=wss://testnet-rpc.siltnetwork.org EXT=dir SHOTS=dir node devmode44.ts
import { readFileSync } from "node:fs"
import type { Page } from "../node_modules/playwright-core/index.mjs"
import { chooseTestnet, openWallet, startImport } from "./wallet.ts"

const vendor = new URL("../apps/extension/src/vendor/bittensor-core/", import.meta.url)
const core = await import(new URL("bittensor_core_wasm.js", vendor).href)
await core.default({
  module_or_path: readFileSync(
    new URL("../apps/extension/public/bittensor_core_wasm_bg.wasm", import.meta.url)
  ),
})
const { SiltClient } = await import("../apps/extension/src/ui/silt/chain/client.ts")
const client = new SiltClient(process.env.EP ?? "wss://testnet-rpc.siltnetwork.org", core)
const read = (item: string, params: unknown[] = []) =>
  client.storageOrDefault<any>("SubtensorModule", item, params)

const wallet = await openWallet("devmode44")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)

// a throwaway account, imported so the script knows its address; it never holds anything
const words: string = core.Keypair.generateMnemonic(24)
const own: string = core.Keypair.fromMnemonic(words, core.CryptoType.MlDsa65Fixed).ss58Address
{
  const first = await ctx.newPage()
  await first.setViewportSize({ width: 1280, height: 800 })
  await startImport(first, url)
  // 4.4: mainnet by default, the testnet only when chosen
  await chooseTestnet(first, url)
  const tab = await ctx.newPage()
  await tab.goto(url("dashboard.html#/accounts/add/mnemonic"))
  await tab.getByPlaceholder("Choose a name").fill("Dev account")
  await tab.getByPlaceholder("Enter your 24 recovery words").fill(words)
  await tab.getByTestId("phrase-account").waitFor()
  await tab.getByTestId("account-add-mnemonic-import-button").click()
  await tab.waitForTimeout(4000)
  const stored = await tab.evaluate(async () =>
    JSON.stringify(await (globalThis as any).chrome.storage.local.get(null))
  )
  check("a throwaway account", stored.includes(own), own)
  await first.close()
  await tab.close()
}

const page = await ctx.newPage()
await page.setViewportSize({ width: 1440, height: 900 })
const go = async (path: string, wait = 3000) => {
  await page.goto(url(`dashboard.html#${path}`))
  await page.waitForTimeout(wait)
}
const setting = () =>
  page.evaluate(
    async () =>
      (await (globalThis as any).chrome.storage.local.get("settings")).settings?.subnetDeveloperMode
  )
const sidebarItem = (p: Page) => p.getByRole("link", { name: "Subnet tools" })
const registerAnywhere = async (p: Page) =>
  p.getByRole("button", { name: "Register a subnet" }).count()

// percentages with 2 decimals, as siltapp (SILT-NUMBER-FORMAT.md)
// 2 decimals, or below 0.01% up to the first digit, cut off (Lee, Dec 15)
const pct = (f: number) => {
  const v = Math.max(0, f * 100)
  if (v === 0 || v >= 0.01) return `${v.toFixed(2)}%`
  const d = Math.min(12, -Math.floor(Math.log10(v)))
  return `${(Math.trunc(v * 10 ** d) / 10 ** d).toFixed(d)}%`
}

// ---- 1. off by default ----
await go("/bittensor/subnets", 2000)
check("subnet developer mode is off on a new wallet", (await setting()) !== true)
await page
  .getByLabel(/^View subnet/)
  .first()
  .waitFor({ timeout: 60_000 })
await shot(page, "dm-1-subnets-off")
check("off: no Register a subnet on the subnets page", (await registerAnywhere(page)) === 0)
check("off: no mention of it either", (await page.getByText("Register a subnet").count()) === 0)
await go("/settings/general")
const toggle = page.getByLabel("Subnet developer mode")
check("General has the Subnet developer mode switch", (await toggle.count()) === 1)
check("and it is off", !(await toggle.isChecked()))
check(
  "with its one-line description",
  (await page.getByText("Tools for miners, validators and subnet owners").count()) === 1
)
check("off: no Subnet tools in the settings menu", (await sidebarItem(page).count()) === 0)
await shot(page, "dm-2-general-off")
await go("/settings/subnet-tools")
check(
  "off: the Subnet tools address goes back to General",
  page.url().endsWith("#/settings/general"),
  page.url()
)
check("off: no Register a subnet in the settings", (await registerAnywhere(page)) === 0)

// ---- 2. turned on from Settings → General ----
// the switch is a hidden checkbox inside its label; the setting is saved after the click
await page.getByLabel("Subnet developer mode").locator("xpath=..").click()
await page.waitForTimeout(800)
check("turning it on is kept", (await setting()) === true)
await sidebarItem(page).waitFor()
check("on: Subnet tools in the settings menu", (await sidebarItem(page).count()) === 1)
await sidebarItem(page).click()
await page.waitForTimeout(3000)
check("on: Subnet tools opens", page.url().endsWith("#/settings/subnet-tools"), page.url())

// hotkeys of the account: a new one owns none
await page.getByTestId("no-hotkeys").waitFor({ timeout: 60_000 })
check("hotkeys: the new account owns none", true)
const limits = await page.getByTestId("take-limits").innerText()
const maxTake = Number(await read("MaxDelegateTake")) / 65535
const minTake = Number(await read("MinDelegateTake")) / 65535
check(
  "take: the network's limits, as the chain has them",
  limits.includes(`${pct(minTake)} to ${pct(maxTake)}`),
  limits
)
await page.waitForTimeout(1000)
await shot(page, "dm-3-tools")

// look up the owner hotkey of subnet 2: its UID and weights, against the chain
const hotkey = String(await read("SubnetOwnerHotkey", [2]))
const uid = await client.storage("SubtensorModule", "Uids", [2, hotkey])
await page.getByLabel("Look up any hotkey").fill(hotkey)
const neuron = page.locator("[data-testid=neuron][data-netuid='2']")
await neuron.getByTestId("weights-state").waitFor({ timeout: 60_000 })
const neuronText = await neuron.innerText()
check(
  "lookup: subnet 2's owner hotkey, with its UID from the chain",
  uid !== null && neuronText.includes(`UID ${uid}`),
  neuronText.replace(/\n/g, " | ")
)
const permits: boolean[] = await read("ValidatorPermit", [2])
check(
  "lookup: its validator permit as the chain says",
  neuronText.includes(`Validator permit\n${permits[Number(uid)] ? "Yes" : "No"}`) ||
    neuronText.includes(`Validator permit\t${permits[Number(uid)] ? "Yes" : "No"}`) ||
    new RegExp(`Validator permit\\s+${permits[Number(uid)] ? "Yes" : "No"}`).test(neuronText)
)
check(
  "lookup: weights and commit-reveal shown",
  /Last weights/.test(neuronText) && /Commit-reveal/.test(neuronText)
)
await neuron.scrollIntoViewIfNeeded()
await shot(page, "dm-4-lookup")

// emissions split of subnet 1, against SubnetEmissionWeights
await page.getByLabel("Subnet", { exact: true }).selectOption("1")
const split = page.getByTestId("split")
await split.waitFor({ timeout: 60_000 })
await page.waitForTimeout(2500)
const vector: unknown[] = await read("SubnetEmissionWeights", [1])
const ONE = 2n ** 64n - 1n
const share = (i: number) => Number((BigInt(String(vector[i])) * 1_000_000n) / ONE) / 1_000_000
const splitText = await split.innerText()
for (const [name, i] of [
  ["Owner", 2],
  ["Validators", 3],
  ["Miners", 4],
] as const)
  check(
    `split of subnet 1: ${name} ${pct(share(i))}, as the chain has it`,
    new RegExp(`${name}\\s+${pct(share(i)).replace(".", "\\.")}`).test(splitText),
    splitText.replace(/\n/g, " | ")
  )
await split.scrollIntoViewIfNeeded()
await shot(page, "dm-5-split")

// registration: the same form, with the price; never reviewed or signed here
await page
  .getByTestId("subnet-tools-register")
  .getByRole("button", { name: "Register a subnet" })
  .click()
await page.getByText("Price now").waitFor({ timeout: 60_000 })
await page.waitForTimeout(1000)
check("register: the registration form opens, with the price", true)
await shot(page, "dm-6-register")
// closed from outside the dialog, as a click on the page behind it does
await page.mouse.click(5, 450)
await page.waitForTimeout(800)
check("register: the form closes", (await page.getByText("Price now").count()) === 0)

// still not back on the subnets page
await go("/bittensor/subnets", 4000)
check("on: the subnets page still has no Register a subnet", (await registerAnywhere(page)) === 0)

// ---- 3. off again ----
await go("/settings/general")
await page.getByLabel("Subnet developer mode").locator("xpath=..").click()
await page.waitForTimeout(800)
check("turning it off is kept", (await setting()) === false)
check("off again: Subnet tools leaves the menu", (await sidebarItem(page).count()) === 0)
await go("/settings/subnet-tools")
check("off again: its address goes back to General", page.url().endsWith("#/settings/general"))

client.close()
process.exit((await finish()) ? 1 : 0)
