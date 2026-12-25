import { Button } from "@ui/components/Button"
import { usePolkadotSigningRequest } from "@ui/domains/Sign/SignRequestContext"
import { SiltReviewCosts } from "@ui/domains/Transactions/SiltReviewDetails"
import { WRONG_CHAIN } from "@ui/silt/submit"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

export const FooterContent: FC<{ seenEnd: boolean }> = ({ seenEnd }) => {
  const { t } = useTranslation()
  const { review, ordersShown, approve, reject, refused, onDone } = usePolkadotSigningRequest()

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
            disabled={!review.isSubmitting && (!review.canSubmit || !ordersShown || !seenEnd)}
            onClick={approve}
          >
            {t("Approve")}
          </Button>
        )}
      </div>
    </>
  )
}
