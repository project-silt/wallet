import type { Address } from "@core/types/base"
import type { Balance, Balances } from "@talismn/balances"
import type { TokenId } from "@talismn/chaindata-provider"
import { isNotNil } from "@talismn/util"
import { useAccounts } from "@ui/state/accounts"
import { type MouseEventHandler, useCallback, useMemo } from "react"

import { useBondModal } from "./useBondModal"

export const useBondButton = ({ balances }: { balances: Balances | null | undefined }) => {
  const ownedAccounts = useAccounts("owned")

  const { open } = useBondModal()

  const ownedAddresses = useMemo(() => ownedAccounts.map(({ address }) => address), [ownedAccounts])

  const [bestBondableBalance, isBonding] = useMemo<[BondableBalance | null, boolean]>(() => {
    if (!balances?.each) return [null, false]

    const bondableBalances = balances.each
      .filter((b) => ownedAddresses.includes(b.address))
      .map((b) => getBondableBalance(b))
      .filter(isNotNil)
      .sort((a, b) => (a.amount === b.amount ? 0 : a.amount > b.amount ? -1 : 1))

    return [
      bondableBalances.length ? bondableBalances[0] : null,
      bondableBalances.some((b) => b.isBonding),
    ]
  }, [balances, ownedAddresses])

  const handleClick: MouseEventHandler<HTMLButtonElement> = useCallback(
    (e) => {
      if (!bestBondableBalance) return
      e.stopPropagation()

      const { address, tokenId } = bestBondableBalance
      open({ address, tokenId })
    },
    [bestBondableBalance, open]
  )

  return {
    canBond: !!bestBondableBalance,
    onClick: bestBondableBalance ? handleClick : null,
    isBonding,
  }
}

type BondableBalance = {
  tokenId: TokenId
  address: Address
  amount: bigint
  isBonding: boolean
}

/** SILT can be staked with validators. Staking alpha on a subnet isn't connected yet. */
const getBondableBalance = (balance: Balance): BondableBalance | null => {
  const token = balance.token
  if (token?.type !== "substrate-native") return null

  return {
    tokenId: token.id,
    address: balance.address,
    amount: balance.transferable.planck,
    isBonding: false,
  }
}
