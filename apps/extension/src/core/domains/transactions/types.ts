import type { Address } from "@talismn/balances"
import type { DotNetworkId, TokenId } from "@talismn/chaindata-provider"

export type TransactionStatus = "unknown" | "pending" | "success" | "error"

export type WalletTransactionInfo =
  | { type: "transfer"; tokenId: TokenId; value: string; to: Address }
  | {
      type: "bittensor-staking"
      fromTokenId: TokenId
      toTokenId: TokenId
      fromAmount: string
      toAmount: string
      hotkey: string
    }
  | {
      /** what an indexed transaction changed in the account: signed amounts, in each token's units */
      type: "silt-change"
      changes: { tokenId: TokenId; amount: string }[]
      /** where a send went: from the wallet's own log, or the indexer's `to` */
      to?: Address
      /** who sent a transfer the account received: the indexer's `from` */
      from?: Address
    }

/**
 * One Activity entry: a transaction this wallet sent, from its own log (src/ui/silt/settings.ts
 * recordSent), or what siltapp's indexer recorded for the account (src/ui/silt/activity.ts).
 */
export type WalletTransactionDot = {
  id: string
  platform: "polkadot"
  networkId: DotNetworkId
  account: Address
  hash: `0x${string}`
  status: TransactionStatus
  confirmed: boolean
  siteUrl?: string
  label?: string
  timestamp: number
  txInfo?: WalletTransactionInfo
  blockNumber?: string
  /** SILT, in grains */
  fee?: string
  error?: string
  /** read from siltapp's indexer, not only from this wallet's log */
  indexed?: boolean
  /** a short extra line for the details, such as how many rewards one entry adds up */
  note?: string
}

export type WalletTransaction = WalletTransactionDot
