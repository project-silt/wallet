// SPDX-License-Identifier: GPL-3.0-or-later
// Where an account's staking rewards go (audit WB-6). A site can ask to change it once; after
// that nothing but this says that rewards go elsewhere.

import { setPayee } from "./chain/calls"
import type { SiltClient } from "./chain/client"
import { type Cleared, type Standing, standings } from "./chain/recipients"
import { type Payee, stakingAccount, stakingChain } from "./chain/staking"
import type { SiltDraft } from "./useSiltReview"

export type RewardsTo =
  | { kind: "stake" | "free" | "nobody" }
  | { kind: "own" | "elsewhere"; account: string }
  /** not read, or a choice this wallet doesn't know */
  | { kind: "unreadable" }

/** An account is own only as `standings` says: one that mainnet didn't carry over isn't (WA-1). */
export function rewardsTo(payee: Payee | null, standing: Record<string, Standing>): RewardsTo {
  switch (payee?.kind) {
    case "Staked":
      return { kind: "stake" }
    case "Stash":
    case "Controller": // the same account on Silt: the stash controls itself
      return { kind: "free" }
    case "None":
      return { kind: "nobody" }
    case "Account":
      if (!payee.account) break
      return {
        kind: standing[payee.account] === "own" ? "own" : "elsewhere",
        account: payee.account,
      }
  }
  return { kind: "unreadable" }
}

/** Whether to warn, and to offer sending them back to the stake. */
export const isDiverted = (to: RewardsTo | undefined) =>
  to?.kind === "elsewhere" || to?.kind === "nobody"

export type StakingTerms = {
  rewards: RewardsTo
  /** a validator, or one until recently: unstaking waits this many daily reward rounds */
  waits?: number
}

/** Null: the account has nothing staked, so it has no rewards and can unstake nothing. */
export async function stakingTerms(
  client: SiltClient,
  address: string,
  cleared: Cleared
): Promise<StakingTerms | null> {
  const chain = await stakingChain(client)
  const account = await stakingAccount(client, address, chain.activeEra)
  if (!account) return null
  const to = account.payee?.kind === "Account" ? account.payee.account : undefined
  return {
    rewards: rewardsTo(account.payee, to ? await standings(client, [to], cleared) : {}),
    waits: account.slowUnbond ? chain.bondingDuration : undefined,
  }
}

/** Rewards back to the stake, as when it was made. */
export const rewardsBackDraft = (address: string, genesis: string): SiltDraft => ({
  address,
  genesis,
  call: setPayee("Staked"),
  summary: "Send staking rewards to my stake",
})

/** Where the Staking form's choice sends the rewards: to the stake, or to the free balance. */
export const payeeDraft = (
  address: string,
  genesis: string | undefined,
  payee: "Staked" | "Stash"
): SiltDraft => ({
  address,
  genesis,
  call: setPayee(payee),
  summary:
    payee === "Stash"
      ? "Send staking rewards to my free balance"
      : "Send staking rewards to my stake",
})

/** The form's choice for where rewards go now; null when they go elsewhere or can't be read. */
export const payeeChoiceOf = (to: RewardsTo | undefined): "Staked" | "Stash" | null =>
  to?.kind === "stake" ? "Staked" : to?.kind === "free" ? "Stash" : null
