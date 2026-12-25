// SPDX-License-Identifier: GPL-3.0-or-later
import { log } from "@common/log"
import { Button } from "@ui/components/Button"
import { notify } from "@ui/components/Notifications"
import { useConfirmStep } from "@ui/domains/Transactions/ConfirmStep"
import { plainError } from "@ui/silt/plainError"
import { WRONG_CHAIN } from "@ui/silt/submit"
import type { SiltReview } from "@ui/silt/useSiltReview"
import { type FC, useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

/**
 * Signs what the review step shows, once. `onSent` opens the progress step, which follows
 * `review.result`. If nothing was sent the step stays, and says so.
 */
export const SiltReviewButton: FC<{
  review: SiltReview
  label: string
  /** something the review must still show is being read */
  isWaiting?: boolean
  onSent: () => void
}> = ({ review, label, isWaiting, onSent }) => {
  const { t } = useTranslation()
  const { submit, canSubmit, isSubmitting, blocked, error, unconfirmed } = review

  // enable confirm button 0.5 second after the screen is open, to ensure the user doesnt accidentally click it (ex: double click from prev screen)
  const [isDisabled, setIsDisabled] = useState(true)
  useEffect(() => {
    const timeout = setTimeout(() => setIsDisabled(false), 500)
    return () => clearTimeout(timeout)
  }, [])

  const confirmStep = useConfirmStep()
  const handleClick = useCallback(async () => {
    // the second Confirm step (4.5.0), unless the person turned it off in Settings
    if (!(await confirmStep.ask(review.description?.title ?? label))) return
    try {
      await submit(onSent)
      onSent()
    } catch (err) {
      // nothing was sent
      log.error("Failed to submit", { err })
      notify({
        type: "error",
        title: t("Failed to submit"),
        subtitle: err instanceof Error ? plainError(err.message).slice(0, 200) : t("Unknown error"),
      })
    }
  }, [onSent, submit, t, confirmStep, review.description, label])

  // These calls pay the signer's own accounts or a validator, never a stranger.
  const unknownRecipient = unconfirmed.length
    ? t("Silt doesn't know {{addresses}}, so this can't be signed here.", {
        addresses: unconfirmed.join(", "),
      })
    : undefined
  const problem = error ?? blocked ?? unknownRecipient
  // Nothing was sent, or the wallet is on another network now: only a new review can be signed.
  const mustStartAgain = !!error || blocked === WRONG_CHAIN

  return (
    <div className="flex w-full flex-col gap-4">
      {problem && (
        <div
          className="wrap-anywhere text-center text-alert-warn text-sm"
          data-testid="review-blocked"
        >
          {problem}
        </div>
      )}
      {mustStartAgain && review.canStartAgain ? (
        <Button fullWidth onClick={review.startAgain}>
          {t("Start again")}
        </Button>
      ) : (
        <Button
          primary
          fullWidth
          disabled={isDisabled || isWaiting || !canSubmit || !!unknownRecipient}
          processing={isSubmitting}
          onClick={handleClick}
        >
          {label}
        </Button>
      )}
      {confirmStep.drawer}
    </div>
  )
}
