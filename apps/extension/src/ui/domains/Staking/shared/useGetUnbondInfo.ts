import { stopAndUnbond } from "@ui/silt/chain/calls"
import { siltBalance } from "@ui/silt/chain/reads"
import { stakingAccount, stakingChain } from "@ui/silt/chain/staking"
import { estimateFee } from "@ui/silt/chain/tx"
import { showAmount } from "@ui/silt/chain/units"
import { useSiltQuery } from "@ui/silt/useSiltQuery"
import type { SiltDraft } from "@ui/silt/useSiltReview"

type GetUnbondInfo = {
  address: string | undefined
}

/** Unstaking everything an account has staked: one batch that stops nominating and unbonds. */
export const useGetUnbondInfo = ({ address }: GetUnbondInfo) => {
  const { data, error, isLoading } = useSiltQuery(
    ["unstake", address],
    async ({ client, genesis }) => {
      if (!address) return null
      const rt = await client.runtime()
      const { activeEra } = await stakingChain(client)
      const [account, balance] = await Promise.all([
        stakingAccount(client, address, activeEra),
        siltBalance(client, address),
      ])
      const plancksToUnbond = account?.active ?? 0n
      if (!account || !plancksToUnbond) return { plancksToUnbond, targets: null, canPayFee: true }
      const call = stopAndUnbond(rt, plancksToUnbond)
      const feeEstimate = await estimateFee(
        client,
        rt.composeCall(call.pallet, call.name, call.params)
      )
      const payload: SiltDraft = {
        address,
        genesis,
        call,
        summary: `Unstake ${showAmount(plancksToUnbond)} SILT`,
      }
      return {
        plancksToUnbond,
        targets: account.targets,
        feeEstimate,
        payload,
        canPayFee: balance.free >= feeEstimate,
      }
    },
    { enabled: !!address }
  )

  return {
    plancksToUnbond: data?.plancksToUnbond,
    targets: data?.targets,
    payload: data?.payload,
    canPayFee: data?.canPayFee,
    feeEstimate: data?.feeEstimate,
    isLoading,
    error,
  }
}
