// A throwaway command-line mining key for tests (4.4.3): a fresh random seed, written as siltcli
// writes wallet.key ("SILTML31"), then made into a Silt Wallet backup file with the repo's own
// scripts/silt-cli-key-to-backup.mjs, as a person would. Nothing here is anyone's real key; the
// files go to a new temporary folder and the passwords are made up here.
import { execFileSync } from "node:child_process"
import { pbkdf2Sync, randomBytes, createCipheriv } from "node:crypto"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { sha384 } from "../node_modules/@noble/hashes/sha2.js"
import { ml_dsa65 } from "../node_modules/@noble/post-quantum/ml-dsa.js"
import { encodeAddress } from "../node_modules/@polkadot/util-crypto/index.js"

const MAGIC = Buffer.from("SILTML31")
const DOMAIN = Buffer.from("silt-ml-dsa-65-account-v9\0")

export function throwawayCliKey(dir = mkdtempSync(join(tmpdir(), "clikey443-"))) {
  const seed = randomBytes(32)
  const account = Buffer.from(
    sha384(Buffer.concat([DOMAIN, ml_dsa65.keygen(seed).publicKey])).subarray(0, 32)
  )
  const address = encodeAddress(account, 42)
  const keyPassword = randomBytes(9).toString("base64url")
  const backupPassword = randomBytes(12).toString("base64url")

  // wallet.key: magic | account | salt | nonce | AES-256-GCM(seed) | tag, with magic | account
  // as additional data; the key is PBKDF2-HMAC-SHA256, 600,000 rounds
  const salt = randomBytes(16)
  const nonce = randomBytes(12)
  const cipher = createCipheriv(
    "aes-256-gcm",
    pbkdf2Sync(keyPassword, salt, 600_000, 32, "sha256"),
    nonce
  )
  cipher.setAAD(Buffer.concat([MAGIC, account]))
  const sealed = Buffer.concat([cipher.update(seed), cipher.final()])
  const key = join(dir, "wallet.key")
  writeFileSync(key, Buffer.concat([MAGIC, account, salt, nonce, sealed, cipher.getAuthTag()]), {
    mode: 0o600,
  })

  const backup = join(dir, "mining-backup.json")
  execFileSync(
    "node",
    [join(import.meta.dirname, "../scripts/silt-cli-key-to-backup.mjs"), key, backup],
    {
      input: `${keyPassword}\n${backupPassword}\n${backupPassword}\n`,
      stdio: ["pipe", "pipe", "pipe"],
    }
  )
  return { key, backup, backupPassword, address }
}
