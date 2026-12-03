// SPDX-License-Identifier: GPL-3.0-or-later
import { mnemonicToEntropy } from "@talismn/crypto"
import { passwordStore } from "../app/store.password"
import { keyringStore } from "../keyring/store"
import {
  encryptSpendingKey,
  exportWalletKey,
  identityFromSeed,
  signFromKeyring,
  withBittensorSecret,
} from "./silt-wallet"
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
  if (!["ml-dsa-65", "sr25519"].includes(scheme) || !name?.trim() || name.length > 80)
    throw new Error("Choose an account type and a name.")
  const save = async (secretKey: Uint8Array, mnemonic?: string, derivationPath = "") => {
    if (secretKey.length !== (scheme === "sr25519" ? 64 : 32))
      throw new Error("Invalid signing key.")
    const identity = await identityFromSeed(secretKey, scheme)
    const account = await keyringStore.addSiltAccount({
      name: name.trim(),
      secretKey,
      address: identity.address,
      mnemonic,
      derivationPath,
      curve: scheme === "sr25519" ? "silt-sr25519" : "silt-ml-dsa-65",
      ...(identity.bittensorAddress ? { siltLinkedAddress: identity.bittensorAddress } : {}),
    })
    return account.address
  }
  if (request.source === "backup") {
    const v = request.vault
    if (v?.type !== "silt-wallet" || (v.version === 2 ? "sr25519" : "ml-dsa-65") !== scheme)
      throw new Error("Select a valid encrypted Silt wallet backup.")
    const key = await exportWalletKey(v, request.backupPassword)
    try {
      return await save(key)
    } finally {
      key.fill(0)
    }
  }
  const words = request.mnemonic?.trim().toLowerCase().split(/\s+/u).join(" ")
  if (!words || words.length > 256) throw new Error("Enter a valid recovery phrase.")
  if (scheme === "sr25519") {
    return await withBittensorSecret(
      words,
      request.path ?? "",
      request.phrasePassword ?? "",
      (key: Uint8Array) => save(key, words, request.path ?? "")
    )
  }
  // A quantum wallet recovery phrase encodes exactly the 32-byte Silt ML-DSA seed
  // as 24 English BIP39 words with checksum. A CLI key therefore round-trips exactly.
  if (request.path || request.phrasePassword)
    throw new Error("Silt quantum phrases use a single receiving account.")
  const key = mnemonicToEntropy(words)
  try {
    return await save(key, words)
  } finally {
    key.fill(0)
  }
}

async function checkNetwork(genesis: unknown) {
  const { "silt:network": network } = await chrome.storage.local.get("silt:network")
  if (!network || !/^0x[0-9a-f]{64}$/.test(network.genesis) || network.genesis !== genesis)
    throw new Error("The Silt network changed. Connect and review again.")
}

export async function signSilt(request: SiltSignatureRequest): Promise<SiltTransaction> {
  await passwordStore.checkPassword(request.password)
  const password = await passwordStore.getPassword()
  if (!password) throw new Error("Unlock your wallet first.")
  const account = await keyringStore.getAccount(request.address)
  if (account?.type !== "keypair" || !["silt-ml-dsa-65", "silt-sr25519"].includes(account.curve))
    throw new Error("Select a Silt signing account.")
  await checkNetwork(request.request.genesis)
  const secret = await keyringStore.getAccountSecretKey(account.address, password)
  try {
    if ((await passwordStore.getPassword()) !== password) throw new Error("Wallet was locked.")
    const signed = await signFromKeyring(
      secret,
      account.curve === "silt-sr25519" ? "sr25519" : "ml-dsa-65",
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
    throw new Error("Select a Silt signing account.")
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
