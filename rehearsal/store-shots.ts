// The five store screenshots (1280 x 800), from the built extension on the live testnet with a
// throwaway wallet: portfolio, a subnet, a swap, its review and the colour themes. Signs nothing.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=private-dir SHOTS=dir
//   node store-shots.ts
import { fund, giveBack, makeAccount } from "./account42.ts"
import { client } from "./devtx.ts"
import { openWallet } from "./wallet.ts"

const wallet = await openWallet("store")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const account = await makeAccount(wallet, "Savings")
const open = async (path: string, wait = 8000) => {
  const page = await ctx.newPage()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(url(`dashboard.html#${path}`))
  await page.waitForTimeout(wait)
  await page.mouse.move(2, 2)
  await page.waitForTimeout(300)
  return page
}
try {
  for (const [market, silt, buy] of [
    [2, "1.5", "0.5"],
    [6, "1", "0.3"],
    [9, "0.5", "0.2"],
  ] as const) {
    process.env.FUND = silt
    process.env.BUY = buy
    await fund(check, account.own, market)
  }
  await shot(await open("/portfolio/tokens", 12_000), "1-portfolio")
  await shot(await open("/bittensor/subnets/2", 14_000), "2-subnet")

  const swap = await open("/portfolio/tokens")
  await swap.getByRole("button", { name: "Swap", exact: true }).first().click()
  const modal = swap.locator("#swap-modal")
  for (const [i, token] of ["SILT", "ORCA"].entries()) {
    await modal.locator("button[aria-haspopup=dialog]").nth(i).click()
    const rows = swap.locator("#swap-modal-token-picker").getByTestId("token-picker-row")
    await rows.first().waitFor()
    await rows.getByTestId("picker-token-name").getByText(token, { exact: true }).first().click()
    await swap.waitForTimeout(800)
  }
  await modal.locator("#swap-amount-input").fill("0.5")
  await swap.waitForTimeout(5000)
  await swap.mouse.move(2, 2) // a button under the pointer has another colour
  await swap.waitForTimeout(500)
  await shot(swap, "3-swap")
  await modal.getByRole("button", { name: "Review", exact: true }).click()
  await modal.getByTestId("review").waitFor()
  await swap.waitForTimeout(3000)
  await swap.mouse.move(2, 2) // a button under the pointer has another colour
  await swap.waitForTimeout(500)
  await shot(swap, "4-review")

  // not the validators: the testnet's yearly returns are far from what mainnet will pay
  await shot(await open("/settings/appearance", 4000), "5-appearance")
} catch (e) {
  check("it ran to the end", false, String(e))
  for (const [i, p] of ctx.pages().entries()) await shot(p, `stopped-${i}`).catch(() => {})
} finally {
  await giveBack(check, account)
}
const failed = await finish()
client.close()
process.exit(failed ? 1 : 0)
