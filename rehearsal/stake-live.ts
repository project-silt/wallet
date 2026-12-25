// One-signature staking in the built extension on a live chain: a fresh wallet stakes with one
// signature, then unstakes everything with one signature. Each result is read back from the
// chain. Moves FUND SILT (default 3) from FUNDER_SEED to the throwaway wallet.
//
//   CHROMIUM=… EP=wss://… FUNDER_SEED=… [SHOTS=dir] node stake-live.ts
import { client, devSend, funder } from "./devtx.ts"
import { transferSilt } from "./lib/calls.ts"
import { siltBalance } from "./lib/reads.ts"
import { stakingAccount, stakingChain } from "./lib/staking.ts"
import { createAccount, openWallet } from "./wallet.ts"

const G = 1_000_000_000n
const { tab, url, shot, check, finish } = await openWallet("stake")
await createAccount(tab, url, "Staker")
await tab.goto(url("popup.html?embedded#/receive"))
const own = (await tab.getByTestId("address").innerText()).trim()
const funded = await devSend(funder, transferSilt(own, BigInt(process.env.FUND ?? "3") * G))
check("fund the new account", funded.ok, funded.error)

const me = async () => stakingAccount(client, own, (await stakingChain(client)).activeEra)
const nonce = () => client.nonce(own)
const confirm = async () => {
  const b = tab.getByRole("button", { name: "Confirm and sign" })
  await b.waitFor({ timeout: 30_000 })
  await tab.waitForTimeout(2500)
  await shot(tab, `stake-review-${await nonce()}`)
  await b.click()
  return tab
    .getByRole("heading", { name: "Done" })
    .waitFor({ timeout: 90_000 })
    .then(
      () => true,
      () => false
    )
}

await tab.goto(url("popup.html?embedded#/"))
await tab.reload()
await tab.goto(url("popup.html?embedded#/stake"))
await tab.getByLabel("Amount to stake").waitFor({ timeout: 30_000 })
await tab.getByLabel("Amount to stake").fill("1.5")
await tab.waitForTimeout(2500)
await shot(tab, "stake-form")
await tab.getByRole("button", { name: "Review", exact: true }).click()
check("staking lands", await confirm())
let s = await me()
check("1.5 SILT is staked", s?.active === 1_500_000_000n, String(s?.active))
check("a validator is backed", (s?.targets?.length ?? 0) > 0, `${s?.targets?.length}`)
check("with one signature", (await nonce()) === 1, `nonce ${await nonce()}`)
await tab.getByRole("button", { name: "Close" }).click()
await tab.getByText(/Earning with/).waitFor({ timeout: 30_000 })
await shot(tab, "stake-summary")
await tab.getByRole("tab", { name: "Rewards" }).click()
await tab.waitForTimeout(2500)
await shot(tab, "stake-rewards")

const before = (await siltBalance(client, own)).free
await tab.getByRole("tab", { name: "Unstake" }).click()
await tab.getByRole("button", { name: "Max" }).click()
await shot(tab, "unstake-form")
await tab.getByRole("button", { name: "Review", exact: true }).click()
check("unstaking everything lands", await confirm())
s = await me()
check("nothing is staked", !s || s.active === 0n, String(s?.active))
check("no validator is backed", !s?.targets?.length)
check("with one more signature", (await nonce()) === 2, `nonce ${await nonce()}`)
const b = await siltBalance(client, own)
check(
  "the SILT is usable at once",
  b.free - b.frozen > before - b.frozen - G / 100n,
  `${b.free} free, ${b.frozen} frozen`
)

const failed = await finish()
client.close()
console.log(failed ? `\n${failed} FAILED` : "\nall staking checks passed")
process.exit(failed ? 1 : 0)
