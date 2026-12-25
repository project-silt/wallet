// SPDX-License-Identifier: GPL-3.0-or-later
// Where staking rewards go, chosen on the Staking form with siltapp's words (Lee, Dec 18; siltapp
// Stake.tsx at 5770233). A first stake sends the choice with the stake; an account that stakes
// already saves a change as its own step.
import { Button } from "@ui/components/Button"
import { RESTAKE_NOTE } from "@ui/silt/chain/rounds"
import { REWARDS_CHOICE_NOTE, rewardsChangeNote } from "@ui/silt/chain/stakeReturn"
import { payeeChoiceOf } from "@ui/silt/payee"
import type { FC } from "react"
import { useTranslation } from "react-i18next"
import { useStakingTerms } from "../shared/useStakingTerms"
import { useBondWizard } from "./hooks/useBondWizard"

const OPTIONS = [
  ["Staked", "Add rewards to my stake (compounds)"],
  ["Stash", "Pay to my free balance"],
] as const

export const RewardsChoice: FC = () => {
  const { t } = useTranslation()
  const { account, payee, setPayee, staked, setStep } = useBondWizard()
  const { data, isLoading } = useStakingTerms(account?.address)
  if (!account || account.type === "watch-only" || isLoading || data === undefined) return null

  const isStaking = data !== null && (staked ?? 0n) > 0n
  const current = data === null ? null : payeeChoiceOf(data.rewards)
  // a first stake sends its rewards to the stake unless chosen otherwise
  const choice = payee ?? (data === null ? "Staked" : current)
  const changed = isStaking && payee !== null && payee !== current

  return (
    <fieldset className="flex flex-col gap-2" data-testid="rewards-choice">
      {/* an account that stakes already has its "Rewards go to" row just above */}
      {data === null && <legend className="mb-2 whitespace-nowrap">{t("Rewards go to")}</legend>}
      {OPTIONS.map(([value, text]) => (
        <label key={value} className="flex cursor-pointer items-center gap-3 text-body">
          <input
            type="radio"
            name="payee"
            value={value}
            checked={choice === value}
            onChange={() => setPayee(value)}
            className="size-6 accent-primary"
          />
          {t(text)}
        </label>
      ))}
      <p className="text-body-secondary" data-testid="restake-note">
        {t(RESTAKE_NOTE)}
      </p>
      <p className="text-body-secondary">{t(REWARDS_CHOICE_NOTE)}</p>
      {changed && (
        <>
          <p className="text-alert-warn" data-testid="rewards-change-note">
            {rewardsChangeNote(staked ?? 0n)}
          </p>
          <Button small className="self-start" onClick={() => setStep("rewards")}>
            {t("Save this choice")}
          </Button>
        </>
      )}
    </fieldset>
  )
}
