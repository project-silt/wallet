// SPDX-License-Identifier: GPL-3.0-or-later
// Silt Wallet account model. Adapted from Talisman Wallet v3.7.1 (GPL-3.0-or-later):
// Ethereum, Solana, Bitcoin, Ledger, Polkadot Vault and Signet account types were removed.

/**
 * Signing schemes a Silt Wallet account can hold.
 *
 * - `silt-mldsa65`: a Silt v2 post-quantum account (ML-DSA-65, HashedAccounts pallet),
 *   derived from a 24-word recovery phrase by the bittensor-core signer.
 * - `silt-legacy-mldsa65`: a Silt v1 account. Its 32-byte ML-DSA-65 seed and its address
 *   (SHA-384 of the "silt-ml-dsa-65-account-v9" domain and public key) carry over unchanged.
 */
export type SiltCurve = "silt-mldsa65" | "silt-legacy-mldsa65"

export type AccountBase = {
  /** SS58 address, prefix 42 */
  address: string
  name: string
  createdAt: number
}

export type AccountKeypair = AccountBase & {
  type: "keypair"
  curve: SiltCurve
  mnemonicId?: string
}

/** Someone else's address saved for sending. */
export type AccountContact = AccountBase & {
  type: "contact"
}

/** A public address followed without its key (for example a siltcli mining account). */
export type AccountWatchOnly = AccountBase & {
  type: "watch-only"
  isPortfolio: boolean
}

export type Account = AccountKeypair | AccountContact | AccountWatchOnly

export type AccountType = Account["type"]
