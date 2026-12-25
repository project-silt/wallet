import type { Account, AccountType } from "./account"

export type AccountOfType<Type extends AccountType> = Extract<Account, { type: Type }>

export const isAccountOfType = <Type extends AccountType>(
  account: Account | null | undefined,
  type: Type
): account is AccountOfType<Type> => account?.type === type

export const isAccountInTypes = <Types extends AccountType[]>(
  account: Account | null | undefined,
  types: Types
): account is AccountOfType<Types[number]> => !!account && types.includes(account.type)

export const isAccountExternal = (
  account: Account | null | undefined
): account is AccountOfType<"contact" | "watch-only"> =>
  isAccountInTypes(account, ["contact", "watch-only"])

export const isAccountOwned = (
  account: Account | null | undefined
): account is AccountOfType<"keypair"> => isAccountOfType(account, "keypair")

/** Accounts whose balances appear in the portfolio. */
export const isAccountPortfolio = (account: Account | null | undefined): account is Account =>
  isAccountOwned(account) || (isAccountOfType(account, "watch-only") && account.isPortfolio)

export const isAccountNotContact = (acc: Account) => acc.type !== "contact"

export const isAccountLegacySilt = (account: Account | null | undefined) =>
  isAccountOfType(account, "keypair") && account.curve === "silt-legacy-mldsa65"
