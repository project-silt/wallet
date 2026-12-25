import { isAccountCompatibleWithNetwork } from "@core/domains/accounts/helpers"
import { useAccounts } from "@ui/state/accounts"
import { useBalances } from "@ui/state/balances"
import { useNetworkById, useToken } from "@ui/state/chaindata"
import { useCallback, useEffect, useRef, useState } from "react"

/**
 * The account that trades. What it buys or receives comes back to the same account: an order
 * has no other recipient.
 */
export function useSwapAddresses({ fromTokenId }: { fromTokenId: string | null }) {
  const [fromAddress, setFromAddress] = useState<string | null>(null)
  const ownedAccounts = useAccounts("owned")
  const balances = useBalances("owned")
  const fromToken = useToken(fromTokenId ?? undefined)
  const fromNetwork = useNetworkById(fromToken?.networkId)

  // Track whether the user has explicitly picked an account via the account picker.
  // When true, auto-selection is suppressed to respect the user's choice.
  const fromAddressManuallySet = useRef(false)

  // ─── Auto-select from address based on largest token balance ────
  useEffect(() => {
    if (!fromToken || !fromNetwork || fromAddressManuallySet.current) return

    const compatibleAccounts = ownedAccounts.filter((a) =>
      isAccountCompatibleWithNetwork(fromNetwork, a)
    )

    if (compatibleAccounts.length === 0) {
      setFromAddress(null)
      return
    }

    const accountsWithBalance = compatibleAccounts.map((a) => ({
      address: a.address,
      held: balances
        .find({ address: a.address })
        .each.filter(
          (b) =>
            b.tokenId === fromToken.id ||
            // staked alpha can be sold too
            (fromToken.type === "substrate-dtao" &&
              b.token?.type === "substrate-dtao" &&
              b.token.netuid === fromToken.netuid)
        )
        .reduce((sum, b) => sum + b.total.planck, 0n),
    }))

    accountsWithBalance.sort((a, b) => {
      if (a.held > b.held) return -1
      if (a.held < b.held) return 1
      return 0
    })

    const best = accountsWithBalance[0]
    setFromAddress(best?.address ?? null)
  }, [fromToken, fromNetwork, ownedAccounts, balances])

  // ─── An account that has left the wallet can't trade ────────────
  useEffect(() => {
    if (!fromAddress || !ownedAccounts.length) return
    if (!ownedAccounts.some((a) => a.address === fromAddress)) {
      fromAddressManuallySet.current = false
      setFromAddress(null)
    }
  }, [fromAddress, ownedAccounts])

  // ─── Callbacks for the account picker ───────────────────────────
  const setFromAddressManuallySet = useCallback((address: string | null) => {
    if (address !== null) fromAddressManuallySet.current = true
    setFromAddress(address)
  }, [])

  const resetFromAddressManuallySet = useCallback(() => {
    fromAddressManuallySet.current = false
  }, [])

  return {
    fromAddress,
    setFromAddress: setFromAddressManuallySet,
    setFromAddressManuallySet,
    resetFromAddressManuallySet,
  }
}
