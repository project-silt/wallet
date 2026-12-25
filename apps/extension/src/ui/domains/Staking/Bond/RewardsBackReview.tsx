// SPDX-License-Identifier: GPL-3.0-or-later
import { payeeDraft } from "@ui/silt/payee"
import { useTranslation } from "react-i18next"
import { SapiSendButton } from "../../Transactions/SapiSendButton"
import { StakingAccountDisplay } from "../shared/StakingAccountDisplay"
import { StakingRewardsToRow } from "../shared/StakingRewardsTo"
import { useStakingTerms } from "../shared/useStakingTerms"
import { useBondModal } from "./hooks/useBondModal"
import { useBondWizard } from "./hooks/useBondWizard"

/**
 * Changes where an account's staking rewards go: back to its stake (audit WB-6), or as chosen on
 * the Staking form.
 */
export const RewardsBackReview = () => {
  const { t } = useTranslation()
  const { token, account, payee } = useBondWizard()
  const { close } = useBondModal()
  const { data } = useStakingTerms(account?.address)

  if (!account) return null
  const draft = data && payee ? payeeDraft(account.address, data.back.genesis, payee) : data?.back

  return (
    <div className="flex min-h-0 w-full grow flex-col" data-fits>
      <SapiSendButton
        containerId="StakingModalDialog"
        label={
          payee === "Stash" ? t("Send rewards to my free balance") : t("Send rewards to my stake")
        }
        loading={!data}
        payload={draft}
        onClose={close}
      >
        <div className="flex w-full flex-col gap-6 rounded bg-grey-900 p-8 text-body-secondary">
          <div className="flex items-center justify-between gap-8">
            <div className="whitespace-nowrap">{t("Account")}</div>
            <div className="flex items-center gap-4 overflow-hidden">
              <StakingAccountDisplay address={account.address} chainId={token?.networkId} />
            </div>
          </div>
          <StakingRewardsToRow address={account.address} />
        </div>
      </SapiSendButton>
    </div>
  )
}
