import type { AccountBase, AccountContact, AccountWatchOnly, SiltCurve } from "./account"

export type AddMnemonicOptions = {
  mnemonic: string
  name: string
  confirmed: boolean
}

export type UpdateMnemonicOptions = {
  name?: string
  confirmed?: boolean
}

export type AddSiltAccountOptions = Omit<AccountBase, "createdAt"> & {
  curve: SiltCurve
  /** 32 bytes: phrase entropy for silt-mldsa65, the ML-DSA-65 seed for silt-legacy-mldsa65 */
  secretKey: Uint8Array
  /** keep the recovery phrase so it can be shown again from Settings */
  mnemonic?: string
  /** the user has the phrase backed up (the default); a phrase already kept keeps its own mark */
  confirmed?: boolean
  /** refuse if there is an account already */
  first?: boolean
}

export type AddAccountExternalOptions =
  | Omit<AccountContact, "createdAt">
  | Omit<AccountWatchOnly, "createdAt">

export type UpdateAccountOptions = {
  name?: string
  isPortfolio?: boolean
}
