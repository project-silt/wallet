// 4.4.3: what staked holdings earn a day, on the balances screens (Lee, Dec 18). A wallet that
// only watches a testnet address which stakes SILT and a subnet token: the portfolio, the SILT page
// and the popup each show "≈ X% a day · ≈ Y <token> a day". Sends nothing.
//
//   CHROMIUM=… EXT=<build>/chrome-mv3 [SHOTS=dir] [WATCHED=5…] node returns443.ts
import { chooseTestnet, openWallet, PASSWORD } from "./wallet.ts"
import { untilMainnetAccepted } from "./mainnet443.ts"

/** a public testnet address that stakes SILT and ORCA (SN2), only watched */
const WATCHED = process.env.WATCHED ?? "5Ec6713d5d79Fe52imJRxQ5gk43Z1UEWK5HzmJSwvWEYCpfF"
const { ctx, tab, url, shot, check, finish } = await openWallet("ret-look")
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
await untilMainnetAccepted(tab)
await chooseTestnet(net, url)
await net.close()
await tab.setViewportSize({ width: 1280, height: 860 })
await tab.goto(url("dashboard.html#/portfolio"))
await tab.reload()
const line = tab.getByTestId("holding-return")
const seen = await line
  .first()
  .waitFor({ timeout: 90_000 })
  .then(
    () => true,
    () => false
  )
await tab.waitForTimeout(3000)
check(
  "portfolio: a staked holding shows its daily return",
  seen,
  seen ? (await line.allInnerTexts()).join(" | ") : ""
)
await shot(tab, "1-portfolio")
await tab.goto(url("dashboard.html#/portfolio/tokens/SILT"))
const s2 = await line
  .first()
  .waitFor({ timeout: 60_000 })
  .then(
    () => true,
    () => false
  )
await tab.waitForTimeout(2000)
check("SILT page: daily return", s2, s2 ? (await line.allInnerTexts()).join(" | ") : "")
await shot(tab, "2-silt-page")
// popup portfolio
const pop = await ctx.newPage()
await pop.setViewportSize({ width: 400, height: 600 })
await pop.goto(url("popup.html#/portfolio/tokens"))
const s4 = await pop
  .getByTestId("holding-return")
  .first()
  .waitFor({ timeout: 60_000 })
  .then(
    () => true,
    () => false
  )
await pop.waitForTimeout(2000)
check(
  "popup: daily return",
  s4,
  s4 ? (await pop.getByTestId("holding-return").allInnerTexts()).join(" | ") : ""
)
await shot(pop, "4-popup")
const failed = await finish()
process.exit(failed ? 1 : 0)
