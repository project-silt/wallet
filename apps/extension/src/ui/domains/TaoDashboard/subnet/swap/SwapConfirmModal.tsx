import { Modal } from "@ui/components/Modal"
import { PopupSizeModalContainer } from "@ui/components/PopupSizeModalContainer"
import { RowScroll } from "@ui/components/RowScroll"
import { WizardModalDialog } from "@ui/components/WizardModalDialog"
import { AccountDisplay } from "@ui/domains/Earn/shared/AccountDisplay"
import { SwapConfirmNetwork } from "@ui/domains/Swap/components/SwapConfirm"
import {
  SwapConfirmActions,
  SwapConfirmDetails,
} from "@ui/domains/Swap/components/SwapConfirmActions"
import { SwapProgress } from "@ui/domains/Swap/components/SwapProgress"
import { useSwap } from "@ui/domains/Swap/SwapProvider"
import type { FC } from "react"
import { useTranslation } from "react-i18next"
import {
  SwapConfirmAmountInValue,
  SwapConfirmContainer,
  SwapConfirmEstimatedOutputValue,
  SwapConfirmFieldRow,
} from "./SwapConfirmShared"

const CONTAINER_ID = "tao-swap-confirm-modal"

/** Talisman's confirm step around Swap's review, then Swap's result. */
export const SwapConfirmModal: FC<{
  title: string
  onDone: (fromAddress: string | undefined) => void
}> = ({ title, onDone }) => {
  const { swapView, order, submittedHash } = useSwap()

  return (
    <Modal isOpen={swapView !== "form"}>
      <PopupSizeModalContainer id={CONTAINER_ID} grows>
        {swapView === "submitted" && submittedHash ? (
          <SwapProgress hash={submittedHash} onClose={() => onDone(order?.draft.address)} />
        ) : (
          <Confirm title={title} />
        )}
      </PopupSizeModalContainer>
    </Modal>
  )
}

const Confirm: FC<{ title: string }> = ({ title }) => {
  const { t } = useTranslation()
  const { order, review, gotoForm } = useSwap()
  const trade = order?.trade

  if (!order) return null

  return (
    <WizardModalDialog
      title={trade ? title : t("Cancel order")}
      className="h-auto min-h-0 w-full grow border-none"
      contentClassName="relative flex min-h-0 flex-col overflow-hidden! p-0!"
      // once it is being signed, its result is what comes next
      onBackClick={review.isSubmitting ? undefined : gotoForm}
      onCloseClick={review.isSubmitting ? undefined : gotoForm}
    >
      <RowScroll>
        <div className="flex flex-col gap-8 px-12">
          <SwapConfirmContainer className="w-full shrink-0">
            {trade && (
              <SwapConfirmFieldRow label={t("Amount")}>
                <SwapConfirmAmountInValue
                  tokenId={trade.fromTokenId}
                  valueIn={trade.fromAmount}
                  symbol={order.side === "Buy" ? "SILT" : trade.symbol}
                />
              </SwapConfirmFieldRow>
            )}
            <SwapConfirmFieldRow label={t("Account")}>
              <AccountDisplay address={order.draft.address} iconClassName="text-[1.25rem]" />
            </SwapConfirmFieldRow>
            <SwapConfirmNetwork />
            {trade && (
              <SwapConfirmFieldRow label={t("Estimated amount")}>
                {trade.isLimit ? `${t("at least")} ` : "≈ "}
                <SwapConfirmEstimatedOutputValue
                  valueOut={trade.toAmount}
                  tokenId={trade.toTokenId}
                  symbol={order.side === "Buy" ? trade.symbol : "SILT"}
                />
              </SwapConfirmFieldRow>
            )}
          </SwapConfirmContainer>
          <SwapConfirmDetails />
        </div>
      </RowScroll>
      <SwapConfirmActions
        label={trade ? (order.side === "Buy" ? t("Buy") : t("Sell")) : undefined}
        color={trade && (order.side === "Buy" ? "buy" : "sell")}
      />
    </WizardModalDialog>
  )
}
