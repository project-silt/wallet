#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Turns a command-line Silt key file (siltcli / silt-wallet keygen-encrypted: wallet.key, 116 bytes,
// "SILTML31") into the backup file Silt Wallet opens under "Have a backup file instead? Open it"
// (the Silt Wallet 3.x format, {type:"silt-wallet", version:1}).
//
//   node silt-cli-key-to-backup.mjs WALLET_KEY NEW_BACKUP.json
//
// Runs offline: no network, no dependencies, nothing but Node's own crypto. It asks for the key
// file's password and a new backup password (at least 12 characters, asked twice) at hidden
// prompts. The 32-byte seed is never printed or written unencrypted, and the key file is only read.
// The new file is written owner-only and never over an existing file, then opened again with the
// new password to check it holds the same key.
//
// Formats (both PBKDF2-HMAC-SHA256, 600,000 rounds, then AES-256-GCM over the 32-byte seed):
//   wallet.key : "SILTML31" | account(32) | salt(16) | nonce(12) | seed(32) | tag(16),
//                additional data "SILTML31" | account  (substrate/clients/wallet/src/keys.rs)
//   backup     : JSON, additional data JSON ["silt-wallet",1,"ML-DSA-65",account hex,address]
//                (apps/extension/src/core/silt/legacy.ts)
// Silt Wallet checks on import that the key's own address matches the one in the file.
//
// Without a terminal (tests), the three passwords are read as lines from standard input.
import { createHash, webcrypto } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"

const { subtle } = webcrypto
const MAGIC = Buffer.from("SILTML31")
const FILE_LEN = 116
const ROUNDS = 600_000

const fail = (message) => {
  console.error(`Stopped: ${message}`)
  process.exit(1)
}

// SS58, prefix 42 (the 5… address siltcli shows)
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
const base58 = (bytes) => {
  let n = BigInt(`0x${Buffer.from(bytes).toString("hex")}`)
  let out = ""
  while (n > 0n) {
    out = ALPHABET[Number(n % 58n)] + out
    n /= 58n
  }
  for (const b of bytes) {
    if (b !== 0) break
    out = `1${out}`
  }
  return out
}
const ss58 = (account) => {
  const body = Buffer.concat([Buffer.from([42]), account])
  const sum = createHash("blake2b512")
    .update(Buffer.concat([Buffer.from("SS58PRE"), body]))
    .digest()
  return base58(Buffer.concat([body, sum.subarray(0, 2)]))
}

const aesKey = async (password, salt) =>
  subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: ROUNDS },
    await subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
      "deriveKey",
    ]),
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  )
const backupData = (account, address) =>
  new TextEncoder().encode(JSON.stringify(["silt-wallet", 1, "ML-DSA-65", account, address]))

// ---- passwords: hidden prompts at a terminal, lines from standard input otherwise ----
let piped
const pipedLine = async () => {
  if (!piped) {
    let text = ""
    for await (const chunk of process.stdin) text += chunk
    piped = text.split(/\r?\n/)
  }
  return piped.shift() ?? ""
}
const hidden = (question) =>
  new Promise((resolve) => {
    process.stdout.write(question)
    const stdin = process.stdin
    stdin.setRawMode(true)
    stdin.resume()
    let value = ""
    const onData = (chunk) => {
      for (const ch of chunk.toString("utf8")) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false)
          stdin.pause()
          stdin.off("data", onData)
          process.stdout.write("\n")
          return resolve(value)
        }
        if (ch === "\u0003") {
          stdin.setRawMode(false)
          process.stdout.write("\n")
          process.exit(130)
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1)
        else value += ch
      }
    }
    stdin.on("data", onData)
  })
const ask = (question) => (process.stdin.isTTY ? hidden(question) : pipedLine())

// ---- the key file ----
const [input, output] = process.argv.slice(2)
if (!input || !output) fail("usage: node silt-cli-key-to-backup.mjs WALLET_KEY NEW_BACKUP.json")
if (!output.endsWith(".json")) fail("the new backup file's name must end in .json")
if (existsSync(output)) fail(`${output} already exists; choose a new name`)
const file = readFileSync(input)
if (file.length === 32)
  fail("this is an unencrypted key; protect it first with: siltcli wallet encrypt-backup")
if (file.length !== FILE_LEN || !file.subarray(0, 8).equals(MAGIC))
  fail("not a siltcli key file (expected a 116-byte wallet.key starting SILTML31)")
const accountBytes = file.subarray(8, 40)
const account = accountBytes.toString("hex")
const address = ss58(accountBytes)
console.log(`Key file for ${address}`)

const cliPassword = await ask("Password of this key file (as typed for siltcli): ")
let seed
try {
  seed = new Uint8Array(
    await subtle.decrypt(
      {
        name: "AES-GCM",
        iv: file.subarray(56, 68),
        additionalData: file.subarray(0, 40),
        tagLength: 128,
      },
      await aesKey(cliPassword, file.subarray(40, 56)),
      file.subarray(68, FILE_LEN)
    )
  )
} catch {
  fail("wrong password, or the key file is damaged")
}
if (seed.length !== 32) fail("unexpected key length")

// ---- the new backup ----
const password = await ask("New password for the backup file (12 characters or more): ")
if (password.length < 12) fail("Silt Wallet needs a backup password of at least 12 characters")
if ((await ask("The same new password again: ")) !== password) fail("the two passwords differ")

const salt = webcrypto.getRandomValues(new Uint8Array(16))
const iv = webcrypto.getRandomValues(new Uint8Array(12))
const data = new Uint8Array(
  await subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: backupData(account, address), tagLength: 128 },
    await aesKey(password, salt),
    seed
  )
)
const b64 = (bytes) => Buffer.from(bytes).toString("base64")
const backup = {
  type: "silt-wallet",
  version: 1,
  account,
  address,
  kdf: { name: "PBKDF2-SHA256", iterations: ROUNDS, salt: b64(salt) },
  cipher: { name: "AES-256-GCM", iv: b64(iv), data: b64(data) },
}
writeFileSync(output, `${JSON.stringify(backup, null, 2)}\n`, { mode: 0o600, flag: "wx" })

// ---- open it again, as Silt Wallet will ----
const again = JSON.parse(readFileSync(output, "utf8"))
const reopened = new Uint8Array(
  await subtle.decrypt(
    {
      name: "AES-GCM",
      iv: Buffer.from(again.cipher.iv, "base64"),
      additionalData: backupData(again.account, again.address),
      tagLength: 128,
    },
    await aesKey(password, Buffer.from(again.kdf.salt, "base64")),
    Buffer.from(again.cipher.data, "base64")
  )
)
const same = reopened.length === 32 && reopened.every((b, i) => b === seed[i])
seed.fill(0)
reopened.fill(0)
if (!same) fail("the new file did not open to the same key; do not use it")
console.log(`Written: ${output}`)
console.log(`It opens with the new password and holds the key for ${address}.`)
console.log("In Silt Wallet, check the imported account shows this same address.")
