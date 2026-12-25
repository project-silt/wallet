// 4.4.3: a wallet that only watches opens on what it watches, with no "Get started" (Lee, 4.4), also
// once mainnet is connected. 4.4.2 showed "Get started" below the watched account after connecting.
import { untilMainnetAccepted } from "./mainnet443.ts"
import { openWallet, PASSWORD } from "./wallet.ts"

/** a public testnet address, only watched */
const WATCHED = "5H2jfM6FRDHtmeg9k8mpztp66AFTwhuGrArKdQPEe2o3Vxy6"

const { tab, url, shot, check, finish } = await openWallet("watch443")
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
check("mainnet accepted", await untilMainnetAccepted(tab))

for (const [name, size] of [
  ["dashboard", { width: 1280, height: 860 }],
  ["popup", { width: 400, height: 600 }],
] as const) {
  await tab.setViewportSize(size)
  await tab.goto(url(name === "popup" ? "popup.html#/portfolio" : "dashboard.html#/portfolio"))
  await tab.getByText("Watched", { exact: true }).first().waitFor({ timeout: 20_000 })
  const connected = await tab
    .getByText("Connecting to Silt…")
    .first()
    .waitFor({ state: "detached", timeout: 60_000 })
    .then(
      () => true,
      () => false
    )
  await tab.waitForTimeout(4000)
  await shot(tab, `${name}-connected`)
  check(`${name}: connected to mainnet`, connected)
  check(
    `${name}: no Get started for a wallet that only watches`,
    (await tab.getByTestId("section-get-started").count()) === 0
  )
}
process.exit(await finish())
