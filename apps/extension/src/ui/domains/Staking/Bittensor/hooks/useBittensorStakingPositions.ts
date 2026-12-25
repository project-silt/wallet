import { type DotNetworkId, type SubDTaoToken, subDTaoTokenId } from "@talismn/chaindata-provider"
import { isAddressEqual } from "@talismn/crypto"
import { useAlphaPositions } from "@ui/domains/Staking/hooks/bittensor/useAlphaPositions"
import { useAccounts } from "@ui/state/accounts"
import { useBittensorValidatorsMap } from "@ui/state/bittensor"
import { useTokensMap } from "@ui/state/chaindata"
import { useMemo } from "react"

/** Alpha the wallet's own accounts have staked, one entry per account, subnet and validator. */
export const useBittensorStakingPositions = (networkId: DotNetworkId | null | undefined) => {
  const { data, isLoading, isError } = useAlphaPositions()
  const ownedAccounts = useAccounts("owned")
  const tokens = useTokensMap()
  const { data: validators } = useBittensorValidatorsMap()

  const positions = useMemo(() => {
    if (!networkId || !data) return []

    return data.flatMap(({ address, positions }) =>
      positions.flatMap(({ netuid, staked }) =>
        staked.flatMap(({ hotkey, amount }) => {
          const account = ownedAccounts.find((a) => isAddressEqual(a.address, address))
          const token = tokens[subDTaoTokenId(networkId, netuid)] as SubDTaoToken | undefined
          if (!account || !token) return []
          return {
            id: `${address}:${netuid}:${hotkey}`,
            account,
            token,
            netuid,
            hotkey,
            /** staked alpha, in grains */
            amount,
            validatorName: validators?.[hotkey]?.name ?? undefined,
          }
        })
      )
    )
  }, [data, networkId, ownedAccounts, tokens, validators])

  return { positions, isLoading, isError }
}

export type BittensorStakingPosition = ReturnType<
  typeof useBittensorStakingPositions
>["positions"][number]
