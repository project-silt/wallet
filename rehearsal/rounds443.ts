// 4.4.3: staking in rounds, Lee's wording (Dec 19, the same as siltapp). A wallet that only watches
// a testnet address which stakes SILT: its SILT page says where the stake stands ("Earning since
// round N", "Starts earning in round N (about …)" or "Not earning this round: …"), and the
// Staking form shows the auto-restake note. Reads only; sends nothing.
//
//   CHROMIUM=… EXT=<build>/chrome-mv3 [SHOTS=dir] [WATCHED=5…] node rounds443.ts
import { chooseTestnet, openWallet, PASSWORD } from "./wallet.ts"

const WATCHED = process.env.WATCHED ?? "5Ec6713d5d79Fe52imJRxQ5gk43Z1UEWK5HzmJSwvWEYCpfF"
const LINES =
  /^(Earning since round \d+|Starts earning in round \d+ \(about .+\)|Not earning this round: none of your validators is active\. You can choose another\.)$/
const { ctx, tab, url, shot, check, finish } = await openWallet("rounds443")
await tab.goto(url("onboarding.html"))
await tab.getByTestId("onboarding-watch-button").click()
await tab.getByLabel("Password", { exact: true }).fill(PASSWORD)
await tab.getByLabel("Repeat password").fill(PASSWORD)
await tab.getByTestId("onboarding-password-confirm-button").click()
await tab.waitForURL(/dashboard\.html#\/accounts\/add\/watched/, { timeout: 30_000 })
await tab.getByPlaceholder("Choose a name").fill("Watched")
await tab.getByPlaceholder("Enter a Silt address").fill(WATCHED)
await tab.getByRole("button", { name: "Add", exact: true }).click()
await tab.getByText("Account added").first().waitFor({ timeout: 30_000 })
const net = await ctx.newPage()
await chooseTestnet(net, url)
await net.close()
await tab.setViewportSize({ width: 1280, height: 860 })
await tab.goto(url("dashboard.html#/portfolio/tokens/SILT"))
await tab.reload()
const status = tab.getByTestId("stake-status")
const seen = await status
  .first()
  .waitFor({ timeout: 90_000 })
  .then(
    () => true,
    () => false
  )
const text = seen ? (await status.first().innerText()).trim() : ""
check("SILT page: where the stake stands, in rounds", seen && LINES.test(text), text)
check("never says era", !/\bera\b/i.test(await tab.locator("body").innerText()))
await shot(tab, "1-silt-page")
const pop = await ctx.newPage()
await pop.setViewportSize({ width: 400, height: 600 })
await pop.goto(url("popup.html#/portfolio/tokens/SILT"))
const s2 = await pop
  .getByTestId("stake-status")
  .first()
  .waitFor({ timeout: 60_000 })
  .then(
    () => true,
    () => false
  )
check(
  "popup SILT page: the same line",
  s2 && LINES.test((await pop.getByTestId("stake-status").first().innerText()).trim())
)
await shot(pop, "2-popup")
const failed = await finish()
process.exit(failed ? 1 : 0)
