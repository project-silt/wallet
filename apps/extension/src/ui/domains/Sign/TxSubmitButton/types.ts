import type { SiltDraft } from "@ui/silt/useSiltReview"
import type { ReactNode } from "react"

export type TxSubmitButtonTransactionDot = {
  platform: "polkadot"
  /** the call to review and sign: never its bytes or fee (src/ui/silt/useSiltReview.ts) */
  payload: SiltDraft
}

export type TxSubmitButtonTransaction = TxSubmitButtonTransactionDot

type TransactionPlatform = TxSubmitButtonTransaction["platform"]

export type TxSubmitButtonProps<
  P extends TransactionPlatform | undefined = undefined,
  Tx = P extends "polkadot"
    ? TxSubmitButtonTransactionDot
    : TxSubmitButtonTransaction | null | undefined,
> = {
  tx: Tx
  containerId?: string
  label?: string
  className?: string
  disabled?: boolean
  isProcessing?: boolean
  /**
   *
   * @param txId transaction hash
   * @returns
   */
  onSubmit?: (txId: string) => void
  /** the user closes the progress screen */
  onClose?: () => void
  /** "Go back" on the stop screen for an address Silt has never seen */
  onBack?: () => void
  /** what the screen shows above the review; it scrolls together with it */
  children?: ReactNode
}
