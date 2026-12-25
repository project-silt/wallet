// Gives back what a rehearsal left in its throwaway accounts when it stopped early: every phrase
// in KEEP. An account with a subnet of its own is skipped, as its run gave back already.
//
//   EP=wss://… FUNDER_SEED=… SILT_CORE_NODE=dir KEEP=dir node giveback42.ts
import { readdirSync, readFileSync } from "node:fs"
import { giveBack } from "./account42.ts"
import { CryptoType, client, Keypair } from "./devtx.ts"

const keep = process.env.KEEP ?? ""
const check = (what: string, ok: boolean, detail = "") =>
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`)
const owners = (await client.storageMap<string>("SubtensorModule", "SubnetOwner")).map(([, o]) =>
  String(o)
)
for (const name of readdirSync(keep).filter((f) => f.endsWith(".phrase"))) {
  const file = `${keep}/${name}`
  const kp = Keypair.fromMnemonic(readFileSync(file, "utf8"), CryptoType.MlDsa65Fixed)
  if (!owners.includes(kp.ss58Address)) await giveBack(check, { own: kp.ss58Address, kp, file })
}
client.close()
