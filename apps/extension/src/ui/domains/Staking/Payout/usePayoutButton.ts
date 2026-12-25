import type { Balances } from "@talismn/balances"
import { useAccounts } from "@ui/state/accounts"
import { uniq } from "lodash-es"
import { type MouseEventHandler, useCallback, useMemo } from "react"

import { usePayoutModal } from "./usePayoutModal"
import { useAccountsWithRewards } from "./useUnpaidRewards"

export const usePayoutButton = ({ balances }: { balances: Balances | null | undefined }) => {
  const ownedAccounts = useAccounts("owned")
  const { open } = usePayoutModal()

  const addresses = useMemo(() => {
    const owned = ownedAccounts.map(({ address }) => address)
    return uniq(
      (balances?.each ?? [])
        .filter((b) => b.token?.type === "substrate-native" && owned.includes(b.address))
        .map((b) => b.address)
    ).sort()
  }, [balances, ownedAccounts])

  const address = useAccountsWithRewards(addresses).data?.[0]

  const onClick: MouseEventHandler<HTMLButtonElement> = useCallback(
    (e) => {
      if (!address) return
      e.stopPropagation()
      open(address)
    },
    [address, open]
  )

  return { canPayOut: !!address, onClick }
}
