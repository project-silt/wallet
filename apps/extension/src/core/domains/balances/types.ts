import type { IBalance } from "@talismn/balances"
import type { TokenId } from "@talismn/chaindata-provider"

import type { Address } from "../../types/base"

/**
 * "initialising" until the first answer, "live" after it. "failed": the node hasn't answered and
 * there is nothing to show. Balances read before a failure stay, each marked "stale".
 */
export type BalanceSubscriptionResponse = {
  status: "initialising" | "live" | "failed"
  balances: IBalance[]
  error?: string
}

export type AddressesAndTokens = {
  addresses: Address[]
  tokenIds: TokenId[]
}
