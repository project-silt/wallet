// Starts a throwaway testnet staker for the payout check: an account needs a whole era of
// nominating before it has a reward. Its phrase is kept in KEEP. Moves FUND SILT from FUNDER_SEED.
//
//   EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=dir node staker42.ts
import { writeFileSync } from "node:fs"
import { sendOrStop } from "./account42.ts"
import { CryptoType, client, funder, Keypair } from "./devtx.ts"
import { bond, nominate, transferSilt } from "./lib/calls.ts"
import { stakingAccount, stakingChain, validators } from "./lib/staking.ts"
import { parseAmount } from "./lib/units.ts"

const check = (what: string, ok: boolean, detail = "") =>
  console.log(`${ok ? "ok  " : "FAIL"} ${what} ${detail}`)
const keep = process.env.KEEP
if (!keep) throw new Error("Set KEEP to a private folder")
const words: string = Keypair.generateMnemonic(24)
const kp = Keypair.fromMnemonic(words, CryptoType.MlDsa65Fixed)
const own: string = kp.ss58Address
writeFileSync(`${keep}/staker-${own}.phrase`, words, { mode: 0o600 })

const chain = await stakingChain(client)
const all = (await validators(client, chain.activeEra)).filter((v) => v.active)
console.log(`     ${own}, era ${chain.activeEra}, ${all.length} active validators`)
await sendOrStop(check, "fund it", funder, transferSilt(own, parseAmount("5.1")))
await sendOrStop(check, "bond 5 SILT", kp, bond(parseAmount("5"), "Stash"))
await sendOrStop(check, "nominate them", kp, nominate(all.slice(0, 16).map((v) => v.stash)))
const me = await stakingAccount(client, own, chain.activeEra)
check(
  "it nominates",
  !!me?.targets?.length,
  `${me?.active} grains, ${me?.targets?.length} validators`
)
process.exit(0)
