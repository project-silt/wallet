import { SignedAmount } from "@ui/domains/Transactions/SignedAmount"
import { stakedNote } from "@ui/silt/chain/rounds"
import { siltappAmount } from "@ui/silt/chain/stakeReturn"
import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { TokenLogo } from "../../Asset/TokenLogo"
import { SapiSendButton } from "../../Transactions/SapiSendButton"
import { StakingAccountDisplay } from "../shared/StakingAccountDisplay"
import { StakingRewardsToRow } from "../shared/StakingRewardsTo"
import { StakingUnbondingPeriod } from "../shared/StakingUnbondingPeriod"
import { StakingValidators } from "../shared/StakingValidators"
import { useBondModal } from "./hooks/useBondModal"
import { useBondWizard } from "./hooks/useBondWizard"

export const BondReview = () => {
  const { t } = useTranslation()
  const { token, formatter, account, payload, targets, isStaking, round, plancks } = useBondWizard()
  const { close } = useBondModal()
  // when the stake starts earning, worked out as it goes out (Lee's wording, rounds.ts)
  const [note, setNote] = useState<string>()
  const handleSubmitted = useCallback(() => {
    if (!round || !plancks) return
    setNote(
      stakedNote({
        added: !!isStaking,
        amountText: siltappAmount(plancks, 4, 0),
        era: round,
        now: Date.now(),
      })
    )
  }, [isStaking, plancks, round])

  const [isDisabled, setIsDisabled] = useState(true)

  useEffect(() => {
    // enable confirm button 0.5 second after the screen is open, to ensure the user doesnt accidentally click it (ex: double click from prev screen)
    const timeout = setTimeout(() => {
      setIsDisabled(false)
    }, 500)
    return () => clearTimeout(timeout)
  }, [])

  if (!account) return null

  return (
    <div className="flex min-h-0 w-full grow flex-col" data-fits>
      <SapiSendButton
        containerId="StakingModalDialog"
        label={t("Stake")}
        loading={!payload}
        payload={payload ?? undefined}
        onClose={close}
        disabled={isDisabled}
        onSubmitted={handleSubmitted}
        successNote={note}
      >
        <div className="flex w-full flex-col rounded bg-grey-900 p-8 text-body-secondary">
          <div className="flex items-center justify-between gap-8 pb-2">
            <div className="whitespace-nowrap">{t("Amount")} </div>
            <div className="flex items-center gap-4 overflow-hidden">
              <TokenLogo tokenId={token?.id} className="shrink-0 text-lg" />
              <span className="text-body">
                <SignedAmount tokenId={token?.id} planck={formatter?.planck} />
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-8 pt-2">
            <div className="whitespace-nowrap">{t("Account")} </div>
            <div className="flex items-center gap-4 overflow-hidden">
              <StakingAccountDisplay address={account.address} chainId={token?.networkId} />
            </div>
          </div>
          <div className="py-8">
            <hr className="text-grey-800" />
          </div>
          <div className="flex items-center justify-between gap-8 pb-2 text-xs">
            <div className="whitespace-nowrap">{t("Validator")} </div>
            <div className="flex min-w-0 text-body">
              <StakingValidators targets={targets} />
            </div>
          </div>
          <div className="flex items-center justify-between gap-8 pt-2 text-xs">
            <div className="whitespace-nowrap">{t("Unstaking period")} </div>
            <div className="truncate text-body">
              <StakingUnbondingPeriod address={account?.address} />
            </div>
          </div>
          <StakingRewardsToRow address={account.address} className="pt-4" />
        </div>
      </SapiSendButton>
    </div>
  )
}
