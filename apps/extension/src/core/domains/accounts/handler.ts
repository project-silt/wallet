// SPDX-License-Identifier: GPL-3.0-or-later
// Silt Wallet account handler. Adapted from Talisman Wallet v3.7.1 (GPL-3.0-or-later);
// multi-chain derivation, Ledger, QR, JSON and private-key import paths were removed.
import { entropyToMnemonic, isValidMnemonic, mnemonicToEntropy } from "@talismn/crypto"
import { firstValueFrom } from "rxjs"
import { genericAsyncSubscription } from "../../handlers/subscriptions"
import { ExtensionHandler } from "../../libs/Handler"
import { v2Address, v2Descriptor, v2Sign } from "../../silt/keys"
import {
  legacyAddress,
  legacySignTransaction,
  openLegacyBackup,
  sealLegacyBackup,
} from "../../silt/legacy"
import type { MessageTypes, RequestTypes, ResponseType } from "../../types"
import type { Port } from "../../types/base"
import { appStore } from "../app/store.app"
import { keyringStore } from "../keyring/store"
import type {
  RequestAddExternal,
  SiltAccountPreview,
  SiltAccountRequest,
  SiltSignRequest,
  SiltSignResponse,
} from "./types"

const toHex = (bytes: Uint8Array) =>
  `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}` as const

const fromHex = (value: string) => {
  if (!/^0x([0-9a-f]{2})*$/i.test(value)) throw new Error("Expected hex bytes")
  return Uint8Array.from(value.slice(2).match(/../g) ?? [], (b) => Number.parseInt(b, 16))
}

const normalizeWords = (mnemonic: string) => mnemonic.trim().toLowerCase().split(/\s+/u).join(" ")

/** Only the wallet's own pages may create, export or sign. */
const requireExtensionPage = (port: Port) => {
  if (
    port.sender?.id !== chrome.runtime.id ||
    !port.sender.url?.startsWith(chrome.runtime.getURL(""))
  )
    throw new Error("Open the wallet to use this action.")
}

/**
 * Resolve a request to its 32-byte secret, address and (for a phrase) the phrase itself.
 * Both account kinds use 24 English words for 32 bytes:
 * - silt-mldsa65: the words are the bittensor-core mnemonic; the stored secret is its entropy.
 * - silt-legacy-mldsa65: the words encode the v1 ML-DSA-65 seed directly (Silt Wallet 3.x, siltcli).
 */
async function resolveSecret(request: SiltAccountRequest) {
  if (request.source === "legacy-backup") {
    if (request.curve !== "silt-legacy-mldsa65")
      throw new Error("This backup file holds a mining account.")
    const secret = await openLegacyBackup(request.vault, request.backupPassword)
    return { secret, address: legacyAddress(secret), mnemonic: undefined }
  }
  const mnemonic = normalizeWords(request.mnemonic ?? "")
  const count = mnemonic ? mnemonic.split(" ").length : 0
  if (count !== 24) throw new Error(`Enter all 24 recovery words. You entered ${count}.`)
  if (!isValidMnemonic(mnemonic))
    throw new Error("These recovery words aren't valid. Check the spelling and order.")
  const secret = mnemonicToEntropy(mnemonic)
  const address =
    request.curve === "silt-legacy-mldsa65" ? legacyAddress(secret) : await v2Address(mnemonic)
  return { secret, address, mnemonic }
}

/** Public descriptors of v2 accounts, by address (for their silt_ addresses). */
const DESCRIPTORS_KEY = "siltDescriptors"

async function storedDescriptors(): Promise<Record<string, string>> {
  return ((await chrome.storage.local.get(DESCRIPTORS_KEY))[DESCRIPTORS_KEY] ?? {}) as Record<
    string,
    string
  >
}

export default class AccountsHandler extends ExtensionHandler {
  /**
   * The descriptor of every v2 account in the wallet, as hex by address. A descriptor is public
   * but derived from the key, so an account added before 4.1 gets one the first time this runs
   * while the wallet is unlocked; until then it is missing and its 5… address is shown.
   */
  private async descriptors(): Promise<Record<string, string>> {
    const stored = await storedDescriptors()
    const accounts = await firstValueFrom(keyringStore.accounts$)
    const missing = accounts.filter(
      (a) => a.type === "keypair" && a.curve === "silt-mldsa65" && !stored[a.address]
    )
    const password = missing.length ? await this.stores.password.getPassword() : undefined
    if (!password) return stored
    for (const a of missing) {
      const secret = await keyringStore.getAccountSecretKey(a.address, password)
      try {
        const mnemonic = entropyToMnemonic(secret)
        if ((await v2Address(mnemonic)) !== a.address) continue
        stored[a.address] = toHex(await v2Descriptor(mnemonic))
      } finally {
        secret.fill(0)
      }
    }
    await chrome.storage.local.set({ [DESCRIPTORS_KEY]: stored })
    return stored
  }

  private async preview(request: SiltAccountRequest): Promise<SiltAccountPreview> {
    const { secret, address } = await resolveSecret(request)
    secret.fill(0)
    return { curve: request.curve, address }
  }

  private async add(request: SiltAccountRequest): Promise<string> {
    if (!(await this.stores.password.getPassword())) throw new Error("Unlock your wallet first.")
    const { secret, address, mnemonic } = await resolveSecret(request)
    try {
      const account = await keyringStore.addSiltAccount({
        name: request.name,
        curve: request.curve,
        address,
        secretKey: secret,
        mnemonic,
        confirmed: request.confirmed,
        first: request.first,
      })
      await appStore.setOnboarded()
      if (request.curve === "silt-mldsa65" && mnemonic) {
        const stored = await storedDescriptors()
        stored[account.address] = toHex(await v2Descriptor(mnemonic))
        await chrome.storage.local.set({ [DESCRIPTORS_KEY]: stored })
      }
      return account.address
    } finally {
      secret.fill(0)
    }
  }

  private async sign({ address, payload, generation }: SiltSignRequest): Promise<SiltSignResponse> {
    const password = await this.stores.password.getPassword()
    if (!password) throw new Error("Unlock your wallet first.")
    const account = await keyringStore.getAccount(address)
    if (account?.type !== "keypair")
      throw new Error("Choose an account that holds its key. Watch-only addresses cannot sign.")
    // Silt v2 refuses sr25519, ed25519 and ecdsa signers from genesis: sign only with ML-DSA.
    if (account.curve !== "silt-mldsa65" && account.curve !== "silt-legacy-mldsa65")
      throw new Error("Silt accepts only ML-DSA signatures. This account can't sign.")
    const bytes = fromHex(payload)
    const secret = await keyringStore.getAccountSecretKey(account.address, password)
    try {
      if (account.curve === "silt-legacy-mldsa65") {
        // The whole 5,367-byte signer address (header + signature); see legacy.ts.
        const signerAddress = legacySignTransaction(secret, bytes)
        return { curve: account.curve, signature: toHex(signerAddress) }
      }
      const signature = await v2Sign(entropyToMnemonic(secret), bytes, BigInt(generation ?? "0"))
      return { curve: account.curve, signature: toHex(signature) }
    } finally {
      secret.fill(0)
    }
  }

  private async exportLegacy(address: string, password: string, backupPassword: string) {
    await this.stores.password.checkPassword(password)
    const account = await keyringStore.getAccount(address)
    if (account?.type !== "keypair" || account.curve !== "silt-legacy-mldsa65")
      throw new Error("Only mining accounts export a backup file.")
    // Keys are encrypted with the stored, hashed password, not with the one the user types (WA-2).
    const stored = await this.stores.password.getPassword()
    if (!stored) throw new Error("Unlock your wallet first.")
    const secret = await keyringStore.getAccountSecretKey(account.address, stored)
    try {
      return await sealLegacyBackup(secret, backupPassword)
    } finally {
      secret.fill(0)
    }
  }

  private async addExternal({ type, address, name }: RequestAddExternal) {
    if (!name?.trim()) throw new Error("Enter a name")
    const account = await keyringStore.addAccountExternal(
      type === "watch-only"
        ? { type, address, name: name.trim(), isPortfolio: true }
        : { type, address, name: name.trim() }
    )
    if (type === "watch-only") await appStore.setOnboarded()
    return account.address
  }

  public async handle<TMessageType extends MessageTypes>(
    id: string,
    type: TMessageType,
    request: RequestTypes[TMessageType],
    port: Port
  ): Promise<ResponseType<TMessageType>> {
    switch (type) {
      case "pri(accounts.subscribe)":
        return genericAsyncSubscription<"pri(accounts.subscribe)">(
          id,
          port,
          keyringStore.accounts$,
          async (accounts) => accounts
        )
      case "pri(accounts.silt.preview)":
        requireExtensionPage(port)
        return this.preview(request as SiltAccountRequest)
      case "pri(accounts.silt.add)":
        requireExtensionPage(port)
        return this.add(request as SiltAccountRequest)
      case "pri(accounts.silt.descriptors)":
        requireExtensionPage(port)
        return this.descriptors()
      case "pri(accounts.silt.sign)":
        requireExtensionPage(port)
        return this.sign(request as SiltSignRequest)
      case "pri(accounts.silt.exportLegacy)": {
        requireExtensionPage(port)
        const r = request as RequestTypes["pri(accounts.silt.exportLegacy)"]
        return this.exportLegacy(r.address, r.password, r.backupPassword)
      }
      case "pri(accounts.add.external)":
        return this.addExternal(request as RequestAddExternal)
      case "pri(accounts.forget)": {
        const { address } = request as RequestTypes["pri(accounts.forget)"]
        await keyringStore.removeAccount(address)
        return true
      }
      case "pri(accounts.rename)": {
        const { address, name } = request as RequestTypes["pri(accounts.rename)"]
        if (!name?.trim()) throw new Error("Enter a name")
        await keyringStore.updateAccount(address, { name: name.trim() })
        return true
      }
      case "pri(accounts.external.setIsPortfolio)": {
        const { address, isPortfolio } =
          request as RequestTypes["pri(accounts.external.setIsPortfolio)"]
        await keyringStore.updateAccount(address, { isPortfolio })
        return true
      }
      default:
        throw new Error(`Unable to handle message of type ${type}`)
    }
  }
}
