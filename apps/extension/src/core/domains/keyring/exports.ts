// export only types and type guards, they are needed by the front end
import type { Account } from "@talismn/keyring"

export type * from "@talismn/keyring"

export {
  isAccountInTypes,
  isAccountLegacySilt,
  isAccountNotContact,
  isAccountOfType,
  isAccountOwned,
  isAccountPortfolio,
} from "@talismn/keyring"

/** Silt accounts work on every Silt network: none is bound to one chain. */
export const getAccountGenesisHash = (
  _account: Account | null | undefined
): `0x${string}` | undefined => undefined
