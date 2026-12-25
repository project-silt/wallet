import type { Balances } from "@talismn/balances"
import { isAddressEqual } from "@talismn/crypto"
import { useAccounts } from "@ui/state/accounts"
import { useMemo } from "react"

/** If any of these balances belongs to an account this wallet can sign for. */
export const useHasOwnBalances = (balances: Balances) => {
  const accounts = useAccounts("owned")

  return useMemo(
    () => balances.each.some((b) => accounts.some((a) => isAddressEqual(a.address, b.address))),
    [accounts, balances]
  )
}
