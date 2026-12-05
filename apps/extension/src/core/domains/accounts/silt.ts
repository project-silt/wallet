// SPDX-License-Identifier: GPL-3.0-or-later
import { encodeAddress } from "@polkadot/util-crypto"
import { wordlist } from "@scure/bip39/wordlists/english.js"
import { mnemonicToEntropy } from "@talismn/crypto"
import { passwordStore } from "../app/store.password"
import { keyringStore } from "../keyring/store"
import {
  encryptSpendingKey,
  exportWalletKey,
  identityFromSeed,
  signFromKeyring,
} from "./silt-wallet"
import { getSiltNetwork } from "./silt-network"
import { classicalSiltDestinations } from "./silt-addresses"
import type { SiltAccountRequest, SiltSignatureRequest, SiltTransaction } from "./types"

// Public sites and their content scripts cannot invoke the Silt custody API.
export function requireSiltExtensionDocument(port: chrome.runtime.Port) {
  if (
    port.sender?.id !== chrome.runtime.id ||
    !port.sender.url?.startsWith(chrome.runtime.getURL(""))
  )
    throw new Error("Open the wallet to use this action.")
}

export async function addSiltAccount(request: SiltAccountRequest): Promise<string> {
  if (!(await passwordStore.getPassword())) throw new Error("Unlock your wallet first.")
  const { name, scheme } = request
  if (scheme !== "ml-dsa-65")
    throw new Error("Silt requires a quantum-resistant ML-DSA-65 account.")
  if (!name?.trim() || name.length > 80) throw new Error("Choose an account name.")
  const save = async (secretKey: Uint8Array, mnemonic?: string) => {
    if (secretKey.length !== 32) throw new Error("Expected a 32-byte Silt ML-DSA-65 key.")
    const identity = await identityFromSeed(secretKey, scheme)
    const account = await keyringStore.addSiltAccount({
      name: name.trim(),
      keepWatchedName: request.keepWatchedName,
      secretKey,
      address: identity.address,
      mnemonic,
      derivationPath: "",
      curve: "silt-ml-dsa-65",
    })
    return account.address
  }
  if (request.source === "backup") {
    const v = request.vault
    if (v?.type === "silt-wallet" && v.version === 2)
      throw new Error("Historical sr25519 backup. Keep this file for its original network. Create a new Silt account for ML-DSA-65 signing.")
    if (v?.type !== "silt-wallet" || v.version !== 1)
      throw new Error("Select a valid encrypted Silt wallet backup.")
    const key = await exportWalletKey(v, request.backupPassword)
    try {
      return await save(key)
    } finally {
      key.fill(0)
    }
  }
  const words = request.mnemonic?.trim().toLowerCase().split(/\s+/u).join(" ")
  const entries = words ? words.split(" ") : []
  if (entries.length !== 24)
    throw new Error(`Enter all 24 recovery words. You entered ${entries.length}.`)
  const unknownWord = entries.findIndex((word) => !wordlist.includes(word))
  if (unknownWord !== -1)
    throw new Error(`Word ${unknownWord + 1} is misspelled or unrecognized. Check your backup.`)
  // A quantum wallet recovery phrase encodes exactly the 32-byte Silt ML-DSA seed
  // as 24 English BIP39 words with checksum. A CLI key therefore round-trips exactly.
  if (request.path || request.phrasePassword)
    throw new Error("Silt quantum phrases use a single receiving account.")
  let key: Uint8Array
  try {
    key = mnemonicToEntropy(words)
  } catch {
    throw new Error("These 24 words do not match the recovery phrase checksum. Check the spelling and order.")
  }
  try {
    return await save(key, words)
  } finally {
    key.fill(0)
  }
}

async function checkNetwork(genesis: unknown) {
  const network = await getSiltNetwork()
  if (!network || !/^0x[0-9a-f]{64}$/.test(network.genesis) || network.genesis !== genesis)
    throw new Error("The Silt network changed. Connect and review again.")
}

export async function signSilt(request: SiltSignatureRequest): Promise<SiltTransaction> {
  await passwordStore.checkPassword(request.password)
  const password = await passwordStore.getPassword()
  if (!password) throw new Error("Unlock your wallet first.")
  const account = await keyringStore.getAccount(request.address)
  if (account?.type !== "keypair" || account.curve !== "silt-ml-dsa-65")
    throw new Error("Choose a Silt account that can send transactions. Watch-only and historical accounts are read only.")
  const call = request.request
  const target = request.kind === "transfer" ? call.to :
    request.kind === "stake" && (call.operation === "nominate" || call.operation === "delegate") ? call.validator : undefined
  if (typeof target === "string" && /^[0-9a-f]{64}$/.test(target)) {
    const destination = encodeAddress("0x" + target, 42)
    const saved = await keyringStore.getAccounts()
    if (classicalSiltDestinations(saved).has(destination))
      throw new Error("This is a historical classical address. Choose an ML-DSA-65 Silt account.")
  }
  await checkNetwork(request.request.genesis)
  const secret = await keyringStore.getAccountSecretKey(account.address, password)
  try {
    if ((await passwordStore.getPassword()) !== password) throw new Error("Wallet was locked.")
    const signed = await signFromKeyring(
      secret,
      "ml-dsa-65",
      account.address,
      request.kind,
      request.request
    )
    await checkNetwork(request.request.genesis)
    if ((await passwordStore.getPassword()) !== password) throw new Error("Wallet was locked.")
    return signed
  } finally {
    secret.fill(0)
  }
}

export async function exportSiltBackup(address: string, password: string, backupPassword: string) {
  await passwordStore.checkPassword(password)
  const localPassword = await passwordStore.getPassword()
  const account = await keyringStore.getAccount(address)
  if (
    !localPassword ||
    account?.type !== "keypair" ||
    !["silt-ml-dsa-65", "silt-sr25519"].includes(account.curve)
  )
    throw new Error("Choose a Silt account with an encrypted key backup available.")
  const key = await keyringStore.getAccountSecretKey(account.address, localPassword)
  try {
    const backup = await encryptSpendingKey(
      key,
      backupPassword,
      account.curve === "silt-sr25519" ? "sr25519" : "ml-dsa-65"
    )
    if (backup.address !== account.address || (await passwordStore.getPassword()) !== localPassword)
      throw new Error("Wallet changed during export.")
    return backup.vault
  } finally {
    key.fill(0)
  }
}
