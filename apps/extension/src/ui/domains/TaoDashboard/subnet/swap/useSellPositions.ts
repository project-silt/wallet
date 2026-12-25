// SPDX-License-Identifier: GPL-3.0-or-later
import { isAddressEqual } from "@talismn/crypto"
import { useBittensorStakingPositions } from "@ui/domains/Staking/Bittensor/hooks/useBittensorStakingPositions"
import { useAlphaPositions } from "@ui/domains/Staking/hooks/bittensor/useAlphaPositions"
import { useSwap } from "@ui/domains/Swap/SwapProvider"
import { useAccounts } from "@ui/state/accounts"
import { useToken } from "@ui/state/chaindata"
import { useCallback, useEffect, useMemo } from "react"
import { BITTENSOR_NETWORK_ID } from "../../subnets/constants"

/** What can be sold on this subnet: each account's free alpha and each of its stakes. */
export const useSellPositions = () => {
  const {
    netuid,
    fromTokenId,
    fromAddress,
    fromHotkey,
    setFromAddress,
    setFromHotkey,
    setFromAmount,
  } = useSwap()
  const token = useToken(fromTokenId, "substrate-dtao")
  const accounts = useAccounts("owned")
  const { data, isLoading, isError } = useAlphaPositions()
  const { positions: staked } = useBittensorStakingPositions(BITTENSOR_NETWORK_ID)

  const positions = useMemo(() => {
    if (!token) return []
    const free = (data ?? []).flatMap(({ address, positions }) => {
      const account = accounts.find((a) => isAddressEqual(a.address, address))
      const amount = positions.find((p) => p.netuid === netuid)?.free ?? 0n
      if (!account || !amount) return []
      return { id: `${address}:${netuid}:`, account, token, hotkey: "", amount, validatorName: "" }
    })
    return [
      ...free,
      ...staked
        .filter((p) => p.netuid === netuid)
        .map(({ id, account, token, hotkey, amount, validatorName = "" }) => ({
          id,
          account,
          token,
          hotkey,
          amount,
          validatorName,
        })),
    ]
  }, [data, accounts, staked, token, netuid])

  const selected = positions.find(
    (p) => p.account.address === fromAddress && p.hotkey === fromHotkey
  )

  const select = useCallback(
    (position: SellPosition) => {
      setFromAddress(position.account.address)
      setFromHotkey(position.hotkey)
      setFromAmount(null)
    },
    [setFromAddress, setFromHotkey, setFromAmount]
  )

  // as Talisman does: one is always selected when there are any
  useEffect(() => {
    if (!selected && positions.length) select(positions[0])
  }, [selected, positions, select])

  return { positions, selected, select, isLoading, isError }
}

export type SellPosition = ReturnType<typeof useSellPositions>["positions"][number]
