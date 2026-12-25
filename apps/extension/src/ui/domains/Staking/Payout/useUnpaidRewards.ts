import { payoutMany } from "@ui/silt/chain/calls"
import type { SiltClient } from "@ui/silt/chain/client"
import { MAX_PAYOUTS } from "@ui/silt/chain/describe"
import { eraRewards, stakingAccount, stakingChain } from "@ui/silt/chain/staking"
import { LIVE } from "@ui/silt/live"
import { useSiltQuery } from "@ui/silt/useSiltQuery"
import type { SiltDraft } from "@ui/silt/useSiltReview"

/** The staking rewards an account has earned that nobody has paid out yet. */
const unpaidRewards = async (client: SiltClient, address: string) => {
  const { activeEra } = await stakingChain(client)
  const account = await stakingAccount(client, address, activeEra)
  if (!account) return []
  const validators = [...(account.targets ?? []), ...(account.validating ? [address] : [])]
  return (await eraRewards(client, address, validators, activeEra)).filter((r) => !r.claimed)
}

/** The accounts that have rewards to pay out. */
export const useAccountsWithRewards = (addresses: string[]) =>
  useSiltQuery(
    ["accountsWithRewards", addresses],
    async ({ client }) => {
      const all = await Promise.all(addresses.map((a) => unpaidRewards(client, a)))
      return addresses.filter((_, i) => all[i].length)
    },
    { enabled: !!addresses.length, refetchInterval: LIVE.slow }
  )

/** Paying out up to 2 rewards at once. One already paid fails the whole batch, so it is read anew. */
export const usePayoutInfo = (address: string | null) =>
  useSiltQuery(
    ["payout", address],
    async ({ client, genesis }) => {
      if (!address) return null
      const unpaid = await unpaidRewards(client, address)
      const list = unpaid.slice(0, MAX_PAYOUTS)
      const payload: SiltDraft | undefined = list.length
        ? {
            address,
            genesis,
            call: payoutMany(await client.runtime(), list),
            summary: `Pay out ${list.length} staking reward${list.length === 1 ? "" : "s"}`,
          }
        : undefined
      return {
        payload,
        count: list.length,
        waiting: unpaid.length - list.length,
        amount: list.reduce((sum, r) => sum + r.amount, 0n),
      }
    },
    { enabled: !!address }
  )
