// Types in this file are not exported at the package level
import type { AccountContact, AccountKeypair, AccountWatchOnly } from "../types/account"
import type { Mnemonic } from "../types/mnemonic"

export type MnemonicStorage = Mnemonic & {
  entropy: string // encrypted entropy
}

export type AccountKeypairStorage = AccountKeypair & {
  secretKey: string // encrypted 32-byte secret
}

export type AccountStorage = AccountKeypairStorage | AccountContact | AccountWatchOnly
