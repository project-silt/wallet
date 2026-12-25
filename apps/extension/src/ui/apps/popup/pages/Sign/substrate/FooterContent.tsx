import { Button } from "@ui/components/Button"
import { Checkbox } from "@ui/components/Checkbox"
import { usePolkadotSigningRequest } from "@ui/domains/Sign/SignRequestContext"
import { useConfirmStep } from "@ui/domains/Transactions/ConfirmStep"
import { SiltReviewCosts } from "@ui/domains/Transactions/SiltReviewDetails"
import { WRONG_CHAIN } from "@ui/silt/submit"
import { type FC, useCallback } from "react"
import { useTranslation } from "react-i18next"

export const FooterContent: FC<{ seenEnd: boolean }> = ({ seenEnd }) => {
  const { t } = useTranslation()
  const {
    review,
    ordersShown,
    approve,
    reject,
    refused,
    onDone,
    isAdvanced,
    advancedRead,
    setAdvancedRead,
  } = usePolkadotSigningRequest()
  /** a developer call is approved only after the person ticks that they read every value */
  const ticked = !isAdvanced || advancedRead
  const confirmStep = useConfirmStep("main")
  // the second Confirm step (4.5.0), unless the person turned it off in Settings
  const handleApprove = useCallback(async () => {
    if (await confirmStep.ask(review.description?.title ?? "")) approve()
  }, [confirmStep, review.description, approve])

  if (refused)
    return (
      <Button className="mt-auto" fullWidth onClick={onDone}>
        {t("Close")}
      </Button>
    )

  const canStartAgain = review.canStartAgain && (!!review.error || review.blocked === WRONG_CHAIN)

  return (
    <>
      {review.canSubmit && !seenEnd && (
        <div className="mb-6 text-center text-body-secondary text-xs" data-testid="confirm-hint">
          {t("Scroll to the end to confirm ↓")}
        </div>
      )}
      <SiltReviewCosts review={review} className="px-4" />
      {isAdvanced && review.canSubmit && (
        <Checkbox
          checked={advancedRead}
          onChange={(e) => setAdvancedRead(e.target.checked)}
          className="mb-6 px-4 text-body text-sm"
          data-testid="developer-call-tick"
        >
          {t("I read every value of this developer call")}
        </Checkbox>
      )}
      <div className="mt-auto grid w-full grid-cols-2 gap-12">
        <Button disabled={review.isSubmitting} onClick={reject}>
          {t("Cancel")}
        </Button>
        {canStartAgain ? (
          <Button primary onClick={review.startAgain}>
            {t("Start again")}
          </Button>
        ) : (
          <Button
            processing={review.isSubmitting}
            primary
            disabled={
              !review.isSubmitting && (!review.canSubmit || !ordersShown || !seenEnd || !ticked)
            }
            onClick={handleApprove}
          >
            {t("Approve")}
          </Button>
        )}
      </div>
      {confirmStep.drawer}
    </>
  )
}
