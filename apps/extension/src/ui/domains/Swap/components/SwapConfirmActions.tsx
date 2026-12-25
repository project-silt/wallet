import { log } from "@common/log"
import { Button, type ButtonProps } from "@ui/components/Button"
import { notify } from "@ui/components/Notifications"
import { Skeleton } from "@ui/components/Skeleton"
import { useConfirmStep } from "@ui/domains/Transactions/ConfirmStep"
import { ShortTitle } from "@ui/domains/Transactions/SiltReviewDetails"
import { plainError } from "@ui/silt/plainError"
import { type FC, useCallback } from "react"
import { useTranslation } from "react-i18next"
import { SiltReviewCosts } from "../../Transactions/SiltReviewDetails"
import { useExactValues } from "../../Transactions/useExactValues"
import { useSwap } from "../SwapProvider"
import { OwnOrdersWarning } from "./OwnOrdersWarning"
import { SwapRow } from "./SwapRow"
import { SwapWarning } from "./SwapWarning"

/**
 * What the wallet decoded from the very bytes it will sign, and how the price compares. What it
 * costs is in SwapConfirmActions, by the button.
 */
export const SwapConfirmDetails = () => {
  const { order, review, leftover } = useSwap()
  const { error } = review
  const { shown: description, toggle } = useExactValues(review)

  return (
    <>
      {order?.warnings.map((w) => (
        <SwapWarning key={w}>{w}</SwapWarning>
      ))}
      <OwnOrdersWarning orders={order?.ownOrders} />
      {!!leftover.text && <SwapWarning>{leftover.text}</SwapWarning>}
      <div
        className="relative flex min-h-[2.8rem] w-full shrink-0 flex-col rounded bg-grey-900 px-8 py-6"
        data-testid="review"
      >
        {description ? (
          <>
            <div
              className="font-bold text-body text-xs leading-paragraph [overflow-wrap:anywhere]"
              data-testid="review-title"
            >
              <ShortTitle text={description.title} />
            </div>
            {toggle && <div className="flex py-2">{toggle}</div>}
            {description.lines.map(([label, value], i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines can repeat, and none may be dropped (audit RV-L1)
              <SwapRow key={i} label={label}>
                {value}
              </SwapRow>
            ))}
          </>
        ) : error ? null : (
          <Skeleton className="text-xs">Buy 0.0000 TKN at 0.0000 SILT each</Skeleton>
        )}
        {order?.details.map(([label, value]) => (
          <SwapRow key={label} label={label}>
            {value}
          </SwapRow>
        ))}
      </div>
      {description?.notes.map((note) => (
        <p
          key={note}
          className="w-full shrink-0 px-8 text-body-secondary text-xs leading-paragraph"
        >
          {note}
        </p>
      ))}
    </>
  )
}

export const SwapConfirmActions: FC<{ label?: string; color?: ButtonProps["color"] }> = ({
  label,
  color,
}) => {
  const { t } = useTranslation()
  const { order, review, leftover, rules, gotoForm, gotoSubmitted } = useSwap()
  const { submit, startAgain } = review

  // An order pays no one but the account itself. Anyone else to confirm means it isn't ours.
  const paysOthers = review.unconfirmed.length > 0
  const why =
    review.error ??
    review.blocked ??
    (paysOthers
      ? t("This order would pay another account, so the wallet won't sign it.")
      : undefined)

  const confirmStep = useConfirmStep()
  const handleSubmit = useCallback(async () => {
    // the second Confirm step (4.5.0), unless the person turned it off in Settings
    if (!(await confirmStep.ask(review.description?.title ?? ""))) return
    try {
      const { hash } = await submit(gotoSubmitted)
      gotoSubmitted(hash)
    } catch (err) {
      // nothing was sent
      log.error("Failed to submit", { err })
      notify({
        type: "error",
        title: t("Failed to submit"),
        subtitle: err instanceof Error ? plainError(err.message).slice(0, 200) : t("Unknown error"),
      })
    }
  }, [submit, gotoSubmitted, t, confirmStep, review.description])

  // The prices it was made with are old by now: the form shows what the order would do today.
  const handleStartAgain = useCallback(() => {
    startAgain()
    gotoForm()
  }, [startAgain, gotoForm])

  return (
    <div className="flex w-full shrink-0 grow flex-col px-12 pt-8 pb-12">
      {!!why && (
        <div
          role="alert"
          className="mb-8 w-full shrink-0 rounded-sm bg-black-tertiary px-8 py-4 text-red-400 text-tiny [overflow-wrap:anywhere]"
        >
          {why}
          {paysOthers &&
            review.unconfirmed.map((address) => (
              <div key={address} className="mt-2 select-text text-body">
                {address}
              </div>
            ))}
        </div>
      )}
      <SiltReviewCosts
        review={review}
        withTotal
        deposit={order?.trade ? rules?.offerDeposit : undefined}
      />
      {why && review.canStartAgain ? (
        <Button className="mt-auto w-full shrink-0" primary onClick={handleStartAgain}>
          {t("Start again")}
        </Button>
      ) : (
        <Button
          className="mt-auto w-full shrink-0"
          primary
          color={color}
          disabled={!review.canSubmit || paysOthers || leftover.isLoading}
          processing={review.isSubmitting}
          onClick={handleSubmit}
        >
          {label ??
            (!order?.trade
              ? t("Cancel order")
              : order.trade.isLimit
                ? t("Place order")
                : t("Swap"))}
        </Button>
      )}
      {confirmStep.drawer}
    </div>
  )
}
