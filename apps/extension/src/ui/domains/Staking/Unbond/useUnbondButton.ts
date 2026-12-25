import type { Balances } from "@talismn/balances"
import { stakingAccount, stakingChain } from "@ui/silt/chain/staking"
import { LIVE } from "@ui/silt/live"
import { useSiltQuery } from "@ui/silt/useSiltQuery"
import { useAccounts } from "@ui/state/accounts"
import { uniq } from "lodash-es"
import { type MouseEventHandler, useCallback, useMemo } from "react"
import { useUnbondModal } from "./useUnbondModal"

/** SILT staked with validators can be unstaked. Alpha staked on a subnet isn't connected yet. */
export const useUnbondButton = ({ balances }: { balances: Balances | null | undefined }) => {
  const ownedAccounts = useAccounts("owned")
  const { open } = useUnbondModal()

  const { tokenId, addresses } = useMemo(() => {
    const owned = ownedAccounts.map(({ address }) => address)
    const silt = (balances?.each ?? []).filter(
      (b) => b.token?.type === "substrate-native" && owned.includes(b.address)
    )
    return { tokenId: silt[0]?.tokenId, addresses: uniq(silt.map((b) => b.address)).sort() }
  }, [balances, ownedAccounts])

  const { data: staked } = useSiltQuery(
    ["stakedAccounts", addresses],
    async ({ client }) => {
      const { activeEra } = await stakingChain(client)
      const all = await Promise.all(
        addresses.map(async (address) => ({
          address,
          active: (await stakingAccount(client, address, activeEra))?.active ?? 0n,
        }))
      )
      return all.filter((a) => a.active > 0n).sort((a, b) => (a.active > b.active ? -1 : 1))
    },
    { enabled: !!addresses.length, refetchInterval: LIVE.figures }
  )

  const best = staked?.[0]

  const handleClick: MouseEventHandler<HTMLButtonElement> = useCallback(
    (e) => {
      if (!best || !tokenId) return
      e.stopPropagation()
      open({ address: best.address, tokenId })
    },
    [best, open, tokenId]
  )

  return {
    canUnbond: !!best,
    onClick: best ? handleClick : null,
  }
}
