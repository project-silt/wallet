// SPDX-License-Identifier: GPL-3.0-or-later
import { ownAccounts } from "@ui/silt/chain/recipients"
import { useAccounts } from "@ui/silt/hooks"
import { LIVE } from "@ui/silt/live"
import { rewardsBackDraft, stakingTerms } from "@ui/silt/payee"
import { isMainnet } from "@ui/silt/settings"
import { useSiltQuery } from "@ui/silt/useSiltQuery"

/** Where an account's rewards go and how long unstaking takes, read again while it is shown. */
export const useStakingTerms = (address: string | null | undefined) => {
  const accounts = useAccounts()
  return useSiltQuery(
    ["stakingTerms", address, accounts?.map((a) => a.address)],
    async ({ client, genesis }) => {
      if (!address) return null
      const terms = await stakingTerms(client, address, {
        ...ownAccounts(accounts ?? []),
        isMainnet: await isMainnet(genesis),
      })
      return terms && { ...terms, back: rewardsBackDraft(address, genesis) }
    },
    { enabled: !!address && !!accounts, refetchInterval: LIVE.own }
  )
}
