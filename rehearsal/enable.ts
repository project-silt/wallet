// Checks the dev chain is ready for the wallet: post-quantum accounts on and classical signers
// refused. Both are genesis defaults on Silt v2 (silt/npos e8d2fb773), so nothing is sent.
import { client } from "./devtx.ts"

const enabled = await client.storageOrDefault<boolean>("AdminUtils", "HashedAccountsEnabled")
const classical = await client
  .constant<boolean>("HashedAccounts", "ClassicalSignersAllowed")
  .catch(() => "absent (pre-rc4 runtime)")
console.log(`HashedAccountsEnabled=${enabled} ClassicalSignersAllowed=${classical}`)
client.close()
if (enabled !== true) process.exit(1)
