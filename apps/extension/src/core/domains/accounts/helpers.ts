import type { Network } from "@talismn/chaindata-provider"
import { isSs58Address } from "@talismn/crypto"
import type { Account } from "@talismn/keyring"

/** Every Silt account works on every Silt network. */
export const isAccountCompatibleWithNetwork = (network: Network, account: Account) =>
  !!network && !!account

/**
 * Whether an address has the right format for a Silt network. It does not say that a Silt key
 * made it: sending goes through src/ui/silt/chain/recipients.ts, which does.
 */
export const isAddressCompatibleWithNetwork = (network: Network, address: string) =>
  !!network && isSs58Address(address)
