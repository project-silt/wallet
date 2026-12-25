import { SignedAmount } from "@ui/domains/Transactions/SignedAmount"
import { UNSTAKE_NOTE } from "@ui/silt/chain/rounds"
import { useTranslation } from "react-i18next"
import { TokenLogo } from "../../Asset/TokenLogo"
import { SapiSendButton } from "../../Transactions/SapiSendButton"
import { StakingAccountDisplay } from "../shared/StakingAccountDisplay"
import { StakingUnbondingPeriod } from "../shared/StakingUnbondingPeriod"
import { StakingValidators } from "../shared/StakingValidators"
import { useStakingTerms } from "../shared/useStakingTerms"
import { useUnbondModal } from "./useUnbondModal"
import { useUnbondWizard } from "./useUnbondWizard"

export const UnbondReview = () => {
  const { t } = useTranslation()
  const { close } = useUnbondModal()
  const { token, amountToUnbond, account, payload, errorMessage, targets } = useUnbondWizard()
  // a validator's own stake waits; everyone else unstakes at once (Lee's wording, rounds.ts)
  const { data: terms } = useStakingTerms(account?.address)
  const instant = terms !== undefined && !terms?.waits

  if (!account) return null

  return (
    <div className="flex min-h-0 w-full grow flex-col" data-fits>
      <SapiSendButton
        containerId="StakingModalDialog"
        label={t("Unstake")}
        loading={!payload}
        payload={payload ?? undefined}
        onClose={close}
        problem={errorMessage || undefined}
        successNote={instant ? t(UNSTAKE_NOTE) : undefined}
      >
        <div className="flex w-full flex-col rounded bg-grey-900 p-8 text-body-secondary">
          <div className="flex items-center justify-between gap-8 pb-2">
            <div className="whitespace-nowrap">{t("Amount")} </div>
            <div className="flex items-center gap-4 overflow-hidden">
              <TokenLogo tokenId={token?.id} className="shrink-0 text-lg" />
              <span className="text-body">
                <SignedAmount tokenId={token?.id} planck={amountToUnbond?.planck} round="down" />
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
          <div className="flex items-center justify-between gap-8 py-2 text-xs">
            <div className="whitespace-nowrap">{t("Unstaking period")} </div>
            <div className="truncate text-body">
              <StakingUnbondingPeriod address={account?.address} />
            </div>
          </div>
          {instant && (
            <p className="pt-4 text-xs leading-paragraph" data-testid="unstake-note">
              {t(UNSTAKE_NOTE)}
            </p>
          )}
        </div>
      </SapiSendButton>
    </div>
  )
}
