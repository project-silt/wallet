// SPDX-License-Identifier: GPL-3.0-or-later
import { nominatedIn, roundOf, stakeStatus } from "./chain/rounds"
import { stakeNetwork } from "./chain/stakeReturn"
import { stakingAccount, stakingChain } from "./chain/staking"
import { LIVE } from "./live"
import { useSiltQuery } from "./useSiltQuery"

/**
 * The SILT an account stakes, in rounds (Lee, Dec 19): "Starts earning in round N (about …)",
 * "Earning since round N", or not earning because none of its validators is active. Null when it
 * has chosen no validators. Read every 30 s, the last line kept meanwhile.
 */
export function useStakeStatus(address: string | undefined) {
  const { data } = useSiltQuery(
    ["stakeStatus", address],
    async ({ client }) => {
      if (!address) return null
      const chain = await stakingChain(client)
      const [account, chosenIn, network] = await Promise.all([
        stakingAccount(client, address, chain.activeEra),
        nominatedIn(client, address),
        stakeNetwork(client),
      ])
      const targets = account?.targets ?? []
      return stakeStatus({
        era: roundOf(chain),
        now: Date.now(),
        nominatedIn: chosenIn,
        anyActive: targets.some((t) => network.validators.some((v) => v.stash === t && v.active)),
        hasChoice: targets.length > 0,
      })
    },
    { enabled: !!address, refetchInterval: LIVE.figures, keepPrevious: true }
  )
  return data ?? null
}
