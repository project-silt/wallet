// Looks at a subnet that was just registered and not started, on the private chain. Signs nothing.
import { makeAccount } from "./account42.ts"
import { client } from "./devtx.ts"
import { openWallet } from "./wallet.ts"

const wallet = await openWallet("look-local")
const { ctx, url, shot, finish } = wallet
const { tab } = await makeAccount(wallet, "Subnet owner")
await tab.goto(url("dashboard.html#/settings/network"))
await tab.getByPlaceholder("wss://…").fill(process.env.EP as string)
await tab.getByPlaceholder("0x…").fill("")
await tab.getByRole("button", { name: "Save network" }).click()
await tab.getByRole("button", { name: "Confirm and save" }).click()
await tab.getByText("Network saved").waitFor()
for (const [i, path] of ["", "/1"].entries()) {
  await tab.goto(url(`dashboard.html#/bittensor/subnets${path}`))
  await tab.reload()
  await tab.waitForTimeout(9000)
  await shot(tab, `look-${i}`)
  console.log(
    tab.url(),
    (await tab.locator("body").innerText()).replace(/\n+/g, " | ").slice(0, 700)
  )
}
await finish()
client.close()
void ctx
process.exit(0)
