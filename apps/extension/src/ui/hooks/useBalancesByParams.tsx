import type { AddressesAndTokens, BalanceSubscriptionResponse } from "@core/domains/balances/types"
import { bind } from "@react-rxjs/core"
import { Balances } from "@talismn/balances"
import type { TokenId } from "@talismn/chaindata-provider"
import { readBalances } from "@ui/silt/balances"
import { pollChain } from "@ui/silt/streams"
import { toBalanceResponse, useBalancesHydrate } from "@ui/state/balances"
import { useMemo } from "react"
import { map } from "rxjs"

const INITIAL_VALUE: BalanceSubscriptionResponse = { status: "initialising", balances: [] }

const DEFAULT_TOKENS_AND_ADDRESSES: AddressesAndTokens = { addresses: [], tokenIds: [] }

export type BalancesByParamsProps = {
  addressesAndTokens?: AddressesAndTokens
}

const [useRawBalances] = bind(
  (addresses: string) =>
    pollChain((connection) => readBalances(connection, addresses ? addresses.split(",") : [])).pipe(
      map(toBalanceResponse)
    ),
  INITIAL_VALUE
)

/**
 * Balances of accounts that aren't in the wallet. No `tokenIds` means every token.
 * `status` is "failed" when they couldn't be read: an absent balance is then unknown, not 0.
 */
export const useBalancesByParams = ({
  addressesAndTokens = DEFAULT_TOKENS_AND_ADDRESSES,
}: BalancesByParamsProps) => {
  const { addresses, tokenIds } = addressesAndTokens
  const hydrate = useBalancesHydrate()
  const raw = useRawBalances([...addresses].sort().join(","))

  return useMemo(
    () => ({
      status: raw.status,
      error: raw.error,
      balances: new Balances(
        raw.balances.filter((b) => !tokenIds.length || tokenIds.includes(b.tokenId)),
        hydrate
      ),
    }),
    [raw, hydrate, tokenIds]
  )
}

type UseBalanceByParams = {
  address: string | null | undefined
  tokenId: TokenId | null | undefined
}

export const useBalanceByParams = ({ address, tokenId }: UseBalanceByParams) => {
  const { balances } = useBalancesByParams({
    addressesAndTokens: {
      addresses: address ? [address] : [],
      tokenIds: tokenId ? [tokenId] : [],
    },
  })

  return useMemo(() => {
    if (!address || !tokenId) return null
    return balances.find({ address, tokenId }).each[0] ?? null
  }, [balances, address, tokenId])
}
