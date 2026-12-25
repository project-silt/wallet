// SPDX-License-Identifier: GPL-3.0-or-later
import type { Account, SiltCurve } from "@talismn/keyring"

export type { SiltCurve }

/** Where a new signing account's 32-byte secret comes from. */
export type SiltAccountSource =
  | { source: "mnemonic"; mnemonic: string }
  | { source: "legacy-backup"; vault: Record<string, unknown>; backupPassword: string }

export type SiltAccountRequest = SiltAccountSource & {
  name: string
  curve: SiltCurve
  /** the user has the phrase backed up (the default): without it the wallet reminds */
  confirmed?: boolean
  /** the wallet's first account: refused if it already has one */
  first?: boolean
}

export type SiltAccountPreview = {
  curve: SiltCurve
  address: string
}

/** The extension page builds the transaction; the background only signs its payload. */
export type SiltSignRequest = {
  address: string
  /** SCALE signing payload (hex) produced from the chain's metadata */
  payload: `0x${string}`
  /** Hashed ML-DSA accounts sign with a numbered key generation read from the chain */
  generation?: string
  /** Short human summary that the review screen showed; kept for the log only */
  summary: string
}

export type SiltSignResponse = {
  /**
   * hex signature bytes ready for the extrinsic encoder. For silt-legacy-mldsa65 this is the
   * full 5,367-byte legacy signer address, which goes into the extrinsic as Address::Raw.
   */
  signature: `0x${string}`
  curve: SiltCurve
}

export type IdenticonType = "talisman-orb" | "polkadot-identicon"

export type RequestAddExternal = {
  type: "watch-only" | "contact"
  address: string
  name: string
}

export interface AccountsMessages {
  "pri(accounts.subscribe)": [null, boolean, Account[]]
  "pri(accounts.silt.preview)": [SiltAccountRequest, SiltAccountPreview]
  "pri(accounts.silt.add)": [SiltAccountRequest, string]
  "pri(accounts.silt.sign)": [SiltSignRequest, SiltSignResponse]
  "pri(accounts.silt.descriptors)": [null, Record<string, string>]
  "pri(accounts.silt.exportLegacy)": [
    { address: string; password: string; backupPassword: string },
    Record<string, unknown>,
  ]
  "pri(accounts.add.external)": [RequestAddExternal, string]
  "pri(accounts.forget)": [{ address: string }, boolean]
  "pri(accounts.rename)": [{ address: string; name: string }, boolean]
  "pri(accounts.external.setIsPortfolio)": [{ address: string; isPortfolio: boolean }, boolean]
}
