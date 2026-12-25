// SPDX-License-Identifier: GPL-3.0-or-later
// Encrypted Silt Wallet keyring. Adapted from Talisman Wallet v3.7.1 (GPL-3.0-or-later).
import {
  base58,
  blake3,
  entropyToMnemonic,
  isAddressEqual,
  isValidMnemonic,
  mnemonicToEntropy,
  normalizeAddress,
  utf8,
} from "@talismn/crypto"

import type { Account, Mnemonic } from "../types"
import { isAccountExternal } from "../types"
import type {
  AddAccountExternalOptions,
  AddMnemonicOptions,
  AddSiltAccountOptions,
  UpdateAccountOptions,
  UpdateMnemonicOptions,
} from "../types/keyring"
import { changeEncryptedDataPassword, decryptData, encryptData } from "./encryption"
import type { AccountStorage, MnemonicStorage } from "./types"

export type KeyringStorage = {
  passwordCheck: string | null // well-known data encrypted using the password, used to ensure all secrets of the keyring are encrypted with the same password
  mnemonics: MnemonicStorage[]
  accounts: AccountStorage[]
}

export class Keyring {
  #data: KeyringStorage

  protected constructor(data: KeyringStorage) {
    this.#data = structuredClone(data)
  }

  public static create(): Keyring {
    return new Keyring({
      passwordCheck: null, // well-known data encrypted using the password, used to ensure all secrets of the keyring are encrypted with the same password
      mnemonics: [],
      accounts: [],
    })
  }

  public static load(data: KeyringStorage): Keyring {
    if (!data.accounts || !data.mnemonics) throw new Error("Invalid data")

    return new Keyring(data)
  }

  private async checkPassword(password: string, reset = false) {
    if (typeof password !== "string" || !password) throw new Error("password is required")

    const passwordHash = oneWayHash(password)
    const PASSWORD_CHECK_PHRASE = "PASSWORD_CHECK_PHRASE"

    // run through same complexity as for other secrets, to make it so it s not easier to brute force passwordCheck than other secrets
    if (!this.#data.passwordCheck || reset) {
      const bytes = utf8.decode(PASSWORD_CHECK_PHRASE)
      this.#data.passwordCheck = await encryptData(bytes, passwordHash)
    } else {
      try {
        const bytes = await decryptData(this.#data.passwordCheck, passwordHash)
        const text = utf8.encode(bytes)
        if (text !== PASSWORD_CHECK_PHRASE) throw new Error("Invalid password")
      } catch {
        throw new Error("Invalid password")
      }
    }
  }

  /** Returns true if a password has been set on this keyring. */
  public hasPassword(): boolean {
    return this.#data.passwordCheck !== null
  }

  /**
   * Verify a password against the keyring's passwordCheck blob.
   * Returns true on success, false on wrong password.
   * Throws if no password has been set (caller should check hasPassword() first).
   */
  public async verifyPassword(password: string): Promise<boolean> {
    if (!this.#data.passwordCheck) {
      throw new Error("No password set — call hasPassword() before verifyPassword()")
    }
    try {
      await this.checkPassword(password)
      return true
    } catch {
      return false
    }
  }

  /**
   * Initialize the password on a fresh keyring that has no password set.
   * Throws if a password is already set (use changePassword flow instead).
   */
  public async initializePassword(password: string): Promise<void> {
    if (this.#data.passwordCheck !== null) {
      throw new Error("Password already set — cannot re-initialize")
    }
    await this.checkPassword(password, true)
  }

  public toJson() {
    return structuredClone(this.#data)
  }

  public async export(password: string, jsonPassword: string): Promise<KeyringStorage> {
    const keyring = new Keyring(structuredClone(this.#data))

    for (const mnemonic of keyring.#data.mnemonics)
      mnemonic.entropy = await changeEncryptedDataPassword(mnemonic.entropy, password, jsonPassword)

    for (const account of keyring.#data.accounts)
      if (account.type === "keypair")
        account.secretKey = await changeEncryptedDataPassword(
          account.secretKey,
          password,
          jsonPassword
        )

    // reset password check
    await keyring.checkPassword(jsonPassword, true)

    return keyring.toJson()
  }

  public getMnemonics(): Mnemonic[] {
    return this.#data.mnemonics.map(mnemonicFromStorage)
  }

  public async addMnemonic(
    { name, mnemonic, confirmed }: AddMnemonicOptions,
    password: string
  ): Promise<Mnemonic> {
    if (typeof name !== "string" || !name) throw new Error("name is required")
    if (typeof mnemonic !== "string") throw new Error("mnemonic is required")
    if (typeof confirmed !== "boolean") throw new Error("confirmed is required")
    if (!isValidMnemonic(mnemonic)) throw new Error("Invalid mnemonic")

    await this.checkPassword(password)

    const entropy = mnemonicToEntropy(mnemonic)

    // id is a hash of the entropy, helps us prevent having duplicates and allows automatic remapping of accounts/mnemonics if mnemonics are deleted then re-added
    const id = oneWayHash(entropy)

    if (this.#data.mnemonics.find((s) => s.id === id)) throw new Error("Mnemonic already exists")

    const storage: MnemonicStorage = {
      id,
      name,
      entropy: await encryptData(entropy, password),
      confirmed,
      createdAt: Date.now(),
    }

    this.#data.mnemonics.push(storage)

    return mnemonicFromStorage(storage)
  }

  public getMnemonic(id: string): Mnemonic | null {
    const mnemonic = this.#data.mnemonics.find((s) => s.id === id)
    return mnemonic ? mnemonicFromStorage(mnemonic) : null
  }

  public updateMnemonic(id: string, { name, confirmed }: UpdateMnemonicOptions) {
    const mnemonic = this.#data.mnemonics.find((s) => s.id === id)
    if (!mnemonic) throw new Error("Mnemonic not found")
    if (name !== undefined) {
      if (typeof name !== "string" || !name) throw new Error("name must be a string")
      mnemonic.name = name
    }
    if (confirmed !== undefined) {
      if (typeof confirmed !== "boolean") throw new Error("confirmed must be a boolean")
      mnemonic.confirmed = confirmed
    }
    return mnemonicFromStorage(mnemonic)
  }

  public removeMnemonic(id: string) {
    const index = this.#data.mnemonics.findIndex((mnemonic) => mnemonic.id === id)
    if (index === -1) throw new Error("Mnemonic not found")
    this.#data.mnemonics.splice(index, 1)
  }

  async getMnemonicText(id: string, password: string): Promise<string> {
    const mnemonic = this.#data.mnemonics.find((s) => s.id === id)
    if (!mnemonic) throw new Error("Mnemonic not found")

    const entropy = await decryptData(mnemonic.entropy, password)

    return entropyToMnemonic(entropy)
  }

  public getExistingMnemonicId(mnemonic: string): string | null {
    const entropy = mnemonicToEntropy(mnemonic)
    const mnemonicId = oneWayHash(entropy)
    return this.#data.mnemonics.some((s) => s.id === mnemonicId) ? mnemonicId : null
  }

  public getAccounts(): Account[] {
    return this.#data.accounts.map(accountFromStorage)
  }

  public getAccount(address: string): Account | null {
    const account = this.#data.accounts.find((s) => isAddressEqual(s.address, address))
    return account ? accountFromStorage(account) : null
  }

  public updateAccount(address: string, { name, isPortfolio }: UpdateAccountOptions) {
    const account = this.#data.accounts.find((s) => s.address === address)
    if (!account) throw new Error("Account not found")

    if (name) {
      if (typeof name !== "string" || !name) throw new Error("name is required")
      account.name = name
    }
    if (account.type === "watch-only" && isPortfolio !== undefined) {
      if (typeof isPortfolio !== "boolean") throw new Error("isPortfolio must be a boolean")
      account.isPortfolio = isPortfolio
    }
    return accountFromStorage(account)
  }

  public removeAccount(address: string) {
    const index = this.#data.accounts.findIndex((s) => isAddressEqual(s.address, address))
    if (index === -1) throw new Error("Account not found")
    this.#data.accounts.splice(index, 1)
  }

  public addAccountExternal(options: AddAccountExternalOptions): Account {
    const address = normalizeAddress(options.address) // breaks if invalid address

    if (this.getAccount(address)) throw new Error("Account already exists")

    const account: AccountStorage = {
      ...options,
      address,
      createdAt: Date.now(),
    }

    if (!isAccountExternal(account)) throw new Error("Invalid account type")

    this.#data.accounts.push(account)

    return accountFromStorage(account)
  }

  /**
   * Add a Silt signing account. The extension derives the address with its signer first;
   * the keyring stores the encrypted 32-byte secret and, when given, the recovery phrase.
   * A watch-only entry for the same address is upgraded in place.
   */
  public async addSiltAccount(options: AddSiltAccountOptions, password: string): Promise<Account> {
    await this.checkPassword(password)
    const { curve, name, mnemonic, secretKey, confirmed = true, first } = options
    if (first && this.#data.accounts.length) throw new Error("Accounts already exist")
    if (!["silt-mldsa65", "silt-legacy-mldsa65"].includes(curve))
      throw new Error("Silt accounts use ML-DSA-65")
    if (!(secretKey instanceof Uint8Array) || secretKey.length !== 32)
      throw new Error("Expected a 32-byte Silt secret")
    if (typeof name !== "string" || !name.trim() || name.length > 80)
      throw new Error("Enter an account name of up to 80 characters")
    const address = normalizeAddress(options.address)
    const existingIndex = this.#data.accounts.findIndex((entry) =>
      isAddressEqual(entry.address, address)
    )
    const existing = this.#data.accounts[existingIndex]
    if (existing && existing.type !== "watch-only") throw new Error("Account already exists")

    let mnemonicId: string | undefined
    if (mnemonic) {
      if (!isValidMnemonic(mnemonic)) throw new Error("Invalid recovery phrase")
      mnemonicId =
        this.getExistingMnemonicId(mnemonic) ??
        (await this.addMnemonic({ name: name.trim(), mnemonic, confirmed }, password)).id
    }
    const account: AccountStorage = {
      type: "keypair",
      curve,
      name: name.trim(),
      address,
      mnemonicId,
      secretKey: await encryptData(secretKey, password),
      createdAt: existing?.createdAt ?? Date.now(),
    }
    if (existing) this.#data.accounts[existingIndex] = account
    else this.#data.accounts.push(account)
    return accountFromStorage(account)
  }

  public getAccountSecretKey(address: string, password: string): Promise<Uint8Array> {
    if (typeof address !== "string" || !address) throw new Error("address is required")
    if (typeof password !== "string" || !password) throw new Error("password is required")

    const account = this.#data.accounts.find((a) => a.address === normalizeAddress(address))
    if (!account) throw new Error("Account not found")
    if (account.type !== "keypair") throw new Error("Secret key unavailable")

    return decryptData(account.secretKey, password)
  }
}

const oneWayHash = (bytes: Uint8Array | string) => {
  if (typeof bytes === "string") bytes = utf8.decode(bytes)

  // cryptographically secure one way hash
  // outputs 44 characters without special characters
  return base58.encode(blake3(bytes))
}

const mnemonicFromStorage = (data: MnemonicStorage): Mnemonic => {
  const copy = structuredClone(data) as Mnemonic
  if ("entropy" in copy) delete copy.entropy
  return Object.freeze(copy)
}

const accountFromStorage = (data: AccountStorage): Account => {
  const copy = structuredClone(data) as Account
  if ("secretKey" in copy) delete copy.secretKey
  // Silt Wallet 3.x had its own name for the same key (audit WA-3). Only what is read is
  // translated: the stored record stays as that wallet wrote it.
  if (copy.type === "keypair" && (copy.curve as string) === "silt-ml-dsa-65")
    copy.curve = "silt-legacy-mldsa65"
  return Object.freeze(copy)
}
