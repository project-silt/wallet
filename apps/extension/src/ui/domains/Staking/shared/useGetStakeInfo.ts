import { bond, bondAndNominate, bondExtra, type PayeeChoice } from "@ui/silt/chain/calls"
import { maxSilt } from "@ui/silt/chain/maxSend"
import { siltBalance } from "@ui/silt/chain/reads"
import { roundOf } from "@ui/silt/chain/rounds"
import { stakeNetwork } from "@ui/silt/chain/stakeReturn"
import { stakingAccount, stakingChain } from "@ui/silt/chain/staking"
import { estimateFee } from "@ui/silt/chain/tx"
import { showAmount, toBig } from "@ui/silt/chain/units"
import { LIVE } from "@ui/silt/live"
import { useSiltQuery } from "@ui/silt/useSiltQuery"
import type { SiltDraft } from "@ui/silt/useSiltReview"

/** SILT kept free when staking, so the account can still pay to unstake (as in 4.1). */
const STAKE_FEE_RESERVE = 100_000_000n

type GetStakeInfo = {
  address: string | null
  plancks: bigint | null
  /** who to stake with, for an account that isn't staking yet */
  validator: string | null
  /** where a first stake's rewards go (later changes are their own step) */
  payee?: "Staked" | "Stash"
}

/**
 * Staking SILT: what the account stakes already, the minimum, the most it can add and the fee,
 * read from the chain. A first stake bonds and chooses the validator under one signature; after
 * that an amount is added to the stake, and the validators stay as they are.
 */
export const useGetStakeInfo = ({
  address,
  plancks,
  validator,
  payee = "Staked",
}: GetStakeInfo) => {
  const { data, error, isLoading } = useSiltQuery(
    ["stake", address, plancks?.toString(), validator, payee],
    async ({ client, genesis }) => {
      if (!address) return null
      const rt = await client.runtime()
      const chain = await stakingChain(client)
      const [account, balance] = await Promise.all([
        stakingAccount(client, address, chain.activeEra),
        siltBalance(client, address),
      ])
      const isStaking = !!account?.targets?.length
      // Staked without a validator: the wallet signs no call that adds and chooses at once.
      if (account && !isStaking && account.total > 0n)
        throw new Error(
          "This account has SILT staked without a validator. Unstake it, then stake again."
        )
      const targets = isStaking ? (account.targets ?? []) : validator ? [validator] : []
      const callOf = (v: bigint) =>
        isStaking
          ? bondExtra(v)
          : targets.length
            ? bondAndNominate(rt, v, payee as PayeeChoice, targets)
            : bond(v, payee as PayeeChoice)
      const feeOf = (v: bigint) => {
        const { pallet, name, params } = callOf(v)
        return estimateFee(client, rt.composeCall(pallet, name, params))
      }
      const maxFee = await feeOf(maxSilt(balance, 0n, 0n))
      const existential = toBig(rt.constant("Balances", "ExistentialDeposit"))
      const payload: SiltDraft | undefined =
        plancks && plancks > 0n && targets.length
          ? {
              address,
              genesis,
              call: callOf(plancks),
              summary: `Stake ${showAmount(plancks)} SILT`,
              spendSilt: plancks,
            }
          : undefined
      return {
        payload,
        targets,
        isStaking,
        /** the round now, for when a stake starts earning */
        round: roundOf(chain),
        minBond: chain.minNominatorBond,
        staked: account?.active ?? 0n,
        maxPlancks: maxSilt(
          balance,
          existential > STAKE_FEE_RESERVE ? existential : STAKE_FEE_RESERVE,
          maxFee
        ),
        feeEstimate: plancks ? await feeOf(plancks) : maxFee,
      }
    },
    { enabled: !!address }
  )

  return {
    payload: data?.payload,
    targets: data?.targets,
    isStaking: data?.isStaking,
    round: data?.round,
    minBond: data?.minBond,
    staked: data?.staked,
    maxPlancks: data?.maxPlancks,
    feeEstimate: data?.feeEstimate,
    isLoading,
    error,
  }
}

/**
 * The network's staking numbers for the daily return (stakeReturn.ts): read again every 30 s,
 * the last answer kept on screen meanwhile.
 */
export const useStakeNetwork = (enabled = true) =>
  useSiltQuery(["stakeNetwork"], ({ client }) => stakeNetwork(client), {
    enabled,
    refetchInterval: LIVE.figures,
    keepPrevious: true,
  })
