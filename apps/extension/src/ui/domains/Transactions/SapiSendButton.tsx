import { log } from "@common/log"
import { LoaderIcon } from "@talismn/icons"
import { Button, type ButtonProps } from "@ui/components/Button"
import { notify } from "@ui/components/Notifications"
import { RowScroll } from "@ui/components/RowScroll"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { useConfirmStep } from "@ui/domains/Transactions/ConfirmStep"
import { plainError } from "@ui/silt/plainError"
import { WRONG_CHAIN } from "@ui/silt/submit"
import { type SiltDraft, useSiltReview } from "@ui/silt/useSiltReview"
import { useAccountByAddress } from "@ui/state/accounts"
import { cn } from "@ui/util/cn"
import {
  type FC,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { createPortal } from "react-dom"
import { useTranslation } from "react-i18next"
import { SignAlertMessage } from "../Sign/SignAlertMessage"
import { PasswordCheckDrawer } from "./PasswordCheckDrawer"
import { SiltReviewCosts, SiltReviewDetails, SiltReviewProblem } from "./SiltReviewDetails"
import { SendResultProgress } from "./TxProgress"
import { UnknownRecipientDrawer } from "./UnknownRecipientDrawer"

const useLockedDraft = (payload: SiltDraft | undefined) => {
  const [isLocked, setIsLocked] = useState(false)
  const [lockedDraft, setLockedDraft] = useState(payload)

  useEffect(() => {
    if (!isLocked) setLockedDraft(payload)
  }, [isLocked, payload])

  return { setIsLocked, lockedDraft }
}

type SapiSendButtonProps = {
  /** the element the drawers and the progress screen cover */
  containerId?: string
  label?: string
  payload?: SiltDraft
  loading?: boolean
  disabled?: boolean
  className?: string
  color?: ButtonProps["color"]
  checkPassword?: boolean
  /** it went out; stay on this screen, which shows its progress */
  onSubmitted?: (hash: `0x${string}`) => void
  /** the user closes the progress screen */
  onClose?: () => void
  /** "Go back" on the stop screen for an address Silt has never seen */
  onBack?: () => void
  /** what the screen itself shows; it scrolls together with the details, above the button */
  children?: ReactNode
  /** a send, which has its own words for the result */
  isTransfer?: boolean
  /** the screen's own reason why this can't be done now, shown by the button */
  problem?: string
  /** said on the result screen once it went through, in place of "Your transaction was successful!" */
  successNote?: string
}

const Problem: FC<{ children: ReactNode }> = ({ children }) => (
  <SignAlertMessage type="error" className="mt-8 shrink-0">
    {children}
  </SignAlertMessage>
)

/**
 * Reviews, signs and follows one transaction. The details above the button are read back from the
 * bytes it signs, and the progress screen shows what the chain did with them. It stays mounted
 * while the result is open, because the review keeps looking for it.
 */
const LocalAccountSendButton: FC<SapiSendButtonProps> = ({
  label,
  payload,
  disabled,
  className,
  containerId,
  color,
  checkPassword,
  onSubmitted,
  onClose,
  onBack,
  children,
  isTransfer,
  problem,
  successNote,
}) => {
  const { t } = useTranslation()

  const [isPasswordDrawerOpen, setIsPasswordDrawerOpen] = useState(false)
  const isPasswordDismissedRef = useRef(false)

  // Lock the draft when password drawer opens to prevent stale payload submission
  const { lockedDraft, setIsLocked } = useLockedDraft(payload)
  const [sentDraft, setSentDraft] = useState<SiltDraft>()
  const review = useSiltReview(sentDraft ?? (checkPassword ? lockedDraft : payload))
  const { submit, startAgain, unconfirmed } = review

  const [hash, setHash] = useState<`0x${string}`>()
  const [isStopDismissed, setIsStopDismissed] = useState(false)

  const confirmStep = useConfirmStep(containerId)
  const handleSubmit = useCallback(async () => {
    // from here the screen's own numbers can change (balance, fee): the review must not
    setSentDraft(checkPassword ? lockedDraft : payload)
    // the second Confirm step (4.5.0), unless the person turned it off in Settings
    if (!(await confirmStep.ask(review.description?.title ?? ""))) {
      setSentDraft(undefined)
      return
    }
    try {
      const result = await submit((hash) => {
        setHash(hash)
        onSubmitted?.(hash)
      })
      setHash(result.hash)
    } catch (err) {
      log.error("Failed to submit", { err })
      notify({
        type: "error",
        title: t("Nothing was sent"),
        subtitle: plainError((err as Error)?.message).slice(0, 200) || t("Unknown error"),
      })
    }
  }, [checkPassword, lockedDraft, payload, submit, onSubmitted, t, confirmStep, review.description])

  const handleStartAgain = useCallback(() => {
    setHash(undefined)
    setSentDraft(undefined)
    setIsStopDismissed(false)
    startAgain()
  }, [startAgain])

  const handleClick = useCallback(() => {
    if (unconfirmed.length) {
      setIsStopDismissed(false)
    } else if (checkPassword) {
      isPasswordDismissedRef.current = false
      setIsLocked(true)
      setIsPasswordDrawerOpen(true)
    } else {
      handleSubmit()
    }
  }, [checkPassword, handleSubmit, setIsLocked, unconfirmed.length])

  const handlePasswordVerified = useCallback(() => {
    if (isPasswordDismissedRef.current) return
    setIsPasswordDrawerOpen(false)
    setIsLocked(false)
    handleSubmit()
  }, [handleSubmit, setIsLocked])

  const handlePasswordDismiss = useCallback(() => {
    isPasswordDismissedRef.current = true
    setIsPasswordDrawerOpen(false)
    setIsLocked(false)
  }, [setIsLocked])

  const handleStopBack = useCallback(() => {
    setIsStopDismissed(true)
    onBack?.()
  }, [onBack])

  const canStartAgain = review.canStartAgain && (!!review.error || review.blocked === WRONG_CHAIN)

  return (
    <>
      <RowScroll>
        {children}
        <SiltReviewDetails review={review} className="mt-8" withProblem={false} />
      </RowScroll>
      {/* by the button, never below the fold: it is why the button is off (audit RC-2) */}
      {problem && <Problem>{problem}</Problem>}
      <SiltReviewProblem review={review} className="mt-8 shrink-0" />
      <SiltReviewCosts review={review} withTotal className="mt-8 mb-0" />
      <div className="min-h-8 grow" />
      {canStartAgain ? (
        <Button className={cn("w-full shrink-0", className)} primary onClick={handleStartAgain}>
          {t("Start again")}
        </Button>
      ) : (
        <Button
          className={cn("w-full shrink-0", className)}
          primary
          disabled={disabled || (!review.canSubmit && !unconfirmed.length && !review.isSubmitting)}
          onClick={handleClick}
          processing={review.isSubmitting}
          color={color}
          data-testid="confirm-and-sign"
        >
          {label ?? t("Confirm")}
        </Button>
      )}
      {confirmStep.drawer}
      <UnknownRecipientDrawer
        addresses={unconfirmed}
        isOpen={!!unconfirmed.length && !isStopDismissed}
        containerId={containerId}
        onBack={handleStopBack}
        onContinue={review.confirmRecipients}
      />
      {checkPassword && (
        <PasswordCheckDrawer
          isOpen={isPasswordDrawerOpen}
          containerId={containerId}
          onVerified={handlePasswordVerified}
          onDismiss={handlePasswordDismiss}
        />
      )}
      {hash &&
        payload &&
        createPortal(
          <div
            // the title is as far down as in Talisman's send and staking windows
            className="absolute inset-0 z-20 size-full bg-black px-12 pt-32 pb-12"
          >
            <SendResultProgress
              isTransfer={isTransfer}
              successNote={successNote}
              account={payload.address}
              hash={hash}
              result={review.result}
              onClose={onClose}
              onStartAgain={review.canStartAgain ? handleStartAgain : undefined}
            />
          </div>,
          (containerId && document.getElementById(containerId)) || document.body
        )}
    </>
  )
}

export const SapiSendButton: FC<SapiSendButtonProps> = (props) => {
  const { t } = useTranslation()
  // Keep the last draft while the screen reads the chain again, so a sent one keeps its result.
  const [payload, setPayload] = useState(props.payload)
  useEffect(() => {
    if (props.payload) setPayload(props.payload)
  }, [props.payload])
  const account = useAccountByAddress(payload?.address)

  const signMethod = useMemo(() => {
    switch (account?.type) {
      case "keypair":
        return "local"
      default:
        if (props.loading) return "loading"
        return "unsupported"
    }
  }, [account, props.loading])

  const disabledButton = (label: ReactNode) => (
    <>
      <RowScroll>{props.children}</RowScroll>
      {props.problem && <Problem>{props.problem}</Problem>}
      <div className="min-h-8 grow" />
      <Button
        className={cn("w-full shrink-0", props.className)}
        primary
        disabled
        color={props.color}
      >
        {label}
      </Button>
    </>
  )
  const loader = <LoaderIcon className="animate-spin-slow text-lg" />

  if (!payload) return disabledButton(props.label ?? loader)

  return (
    <Suspense fallback={<SuspenseTracker name="SapiSendButton" />}>
      {signMethod === "local" && (
        <LocalAccountSendButton
          {...props}
          payload={payload}
          disabled={props.disabled || !props.payload}
        />
      )}
      {signMethod === "loading" && disabledButton(loader)}
      {signMethod === "unsupported" &&
        disabledButton(t("Unsupported account type: {{type}}", { type: account?.type }))}
    </Suspense>
  )
}
