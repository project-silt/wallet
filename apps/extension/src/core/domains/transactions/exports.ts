import { isAddressEqual } from "@talismn/crypto"

import type { WalletTransaction, WalletTransactionInfo } from "./types"

export const isTxInfoTransfer = (
  txInfo: WalletTransactionInfo | undefined
): txInfo is Extract<WalletTransactionInfo, { type: "transfer" }> => txInfo?.type === "transfer"

export const isTxInfoStaking = (
  txInfo: WalletTransactionInfo | undefined
): txInfo is Extract<WalletTransactionInfo, { type: "bittensor-staking" }> =>
  txInfo?.type === "bittensor-staking"

export const filterIsSameNetworkAndAddressTx =
  (ref: WalletTransaction) => (tx: WalletTransaction) => {
    return ref.networkId === tx.networkId && isAddressEqual(ref.account, tx.account)
  }
