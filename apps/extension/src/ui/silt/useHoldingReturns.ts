// SPDX-License-Identifier: GPL-3.0-or-later
import { useMemo } from "react"
import { stakeNetwork } from "./chain/stakeReturn"
import { stakingAccount, stakingChain } from "./chain/staking"
import { validatorYields } from "./chain/subnetFigures"
import {
  type BalanceLike,
  type HeldStake,
  heldStakes,
  holdingReturns,
  type ReturnsRead,
  siltHeldReturn,
} from "./holdingReturns"
import { LIVE } from "./live"
import { useSiltQuery } from "./useSiltQuery"

/**
 * What the staked holdings in these balances earn a day (holdingReturns.ts). Read once a minute,
 * like the other slow numbers; the last answer stays on screen while a new one is read.
 */
export function useHoldingReturns(balances: { each: BalanceLike[] } | null | undefined) {
  const held: HeldStake[] = useMemo(() => heldStakes(balances?.each ?? []), [balances])
  const stakers = useMemo(
    () => [...new Set(held.filter((h) => h.netuid === undefined).map((h) => h.address))].sort(),
    [held]
  )
  const netuids = useMemo(
    () =>
      [...new Set(held.flatMap((h) => (h.netuid === undefined ? [] : [h.netuid])))].sort(
        (a, b) => a - b
      ),
    [held]
  )
  const { data } = useSiltQuery<ReturnsRead>(
    ["holdingReturns", stakers, netuids],
    async ({ client }) => {
      const silt: ReturnsRead["silt"] = {}
      if (stakers.length) {
        const [network, chain] = await Promise.all([stakeNetwork(client), stakingChain(client)])
        await Promise.all(
          stakers.map(async (address) => {
            const account = await stakingAccount(client, address, chain.activeEra)
            const r = account
              ? siltHeldReturn(network, account.active, account.targets ?? [])
              : null
            silt[address] =
              account && r ? { active: account.active.toString(), perDay: Number(r.perDay) } : null
          })
        )
      }
      const yields: ReturnsRead["yields"] = {}
      await Promise.all(
        netuids.map(async (n) => {
          yields[n] = await validatorYields(client, n)
        })
      )
      return { silt, yields }
    },
    { enabled: held.length > 0, refetchInterval: LIVE.slow, keepPrevious: true }
  )
  return useMemo(() => (held.length ? holdingReturns(held, data) : undefined), [held, data])
}
