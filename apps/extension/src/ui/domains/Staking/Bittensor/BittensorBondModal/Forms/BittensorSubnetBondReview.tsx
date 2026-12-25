import { SubnetTokenName } from "@ui/domains/Asset/TokenDisplaySymbol"
import { useLeftoverStake } from "@ui/domains/Staking/shared/useLeftoverStake"
import { useCallback } from "react"
import { useTranslation } from "react-i18next"

import { BittensorStakingModalHeader } from "../../components/BittensorModalHeader"
import { BittensorModalLayout } from "../../components/BittensorModalLayout"
import { SiltReviewButton } from "../../components/SiltReviewButton"
import { SiltReviewDetails } from "../../components/SiltReviewDetails"
import { useBittensorBondModal } from "../../hooks/useBittensorBondModal"
import { useBittensorBondWizard } from "../../hooks/useBittensorBondWizard"

export const BittensorSubnetBondReview = () => {
  const { t } = useTranslation()
  const {
    account,
    nativeToken,
    dtaoToken,
    networkId,
    hotkey,
    netuid,
    amountIn,
    stakeDirection,
    review,
    setStep,
  } = useBittensorBondWizard()
  const { close } = useBittensorBondModal()

  const unstaking =
    stakeDirection === "unbond" && account && hotkey && netuid !== null && amountIn !== null
      ? { address: account.address, hotkey, netuid, amount: amountIn }
      : undefined
  const leftover = useLeftoverStake(unstaking, dtaoToken?.symbol ?? "")

  const handleSent = useCallback(() => setStep("follow-up"), [setStep])

  return (
    <BittensorModalLayout
      header={
        <BittensorStakingModalHeader
          onCloseModal={close}
          title={stakeDirection === "bond" ? t("Confirm staking") : t("Confirm unstaking")}
          onBackClick={review.isSubmitting ? undefined : () => setStep("form")}
          withClose
        />
      }
      className="h-auto min-h-0 grow"
      contentClassName="flex min-h-0 w-full flex-col overflow-y-auto p-12 pt-0"
    >
      <SiltReviewDetails review={review} nativeTokenId={nativeToken?.id} networkId={networkId}>
        <div className="flex items-center justify-between gap-8">
          <div className="whitespace-nowrap">{t("Subnet")}</div>
          <div className="truncate text-body">
            <SubnetTokenName name={dtaoToken?.name ?? ""} />
          </div>
        </div>
      </SiltReviewDetails>
      {leftover.text && (
        <div className="pt-4 text-alert-warn text-xs" data-testid="review-leftover">
          {leftover.text}
        </div>
      )}
      <div className="min-h-8 grow" data-fits></div>
      <SiltReviewButton
        review={review}
        isWaiting={leftover.isLoading}
        label={stakeDirection === "bond" ? t("Stake") : t("Unstake")}
        onSent={handleSent}
      />
    </BittensorModalLayout>
  )
}
