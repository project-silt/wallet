import { cn } from "@ui/util/cn"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

import { TxSubmitButtonFallback } from "./TxSignButtonFallback"
import { TxSubmitButtonDot } from "./TxSubmitButtonDot"
import type { TxSubmitButtonProps } from "./types"

export const TxSubmitButton: FC<TxSubmitButtonProps> = ({
  tx,
  containerId,
  label,
  className,
  disabled,
  isProcessing,
  onSubmit,
  onClose,
  onBack,
  children,
}) => {
  const { t } = useTranslation()

  if (!tx || isProcessing)
    return (
      <>
        {children}
        <TxSubmitButtonFallback
          label={label ?? t("Confirm")}
          disabled={disabled}
          isProcessing={isProcessing}
          className={cn("mt-auto w-full shrink-0", className)}
        />
      </>
    )

  switch (tx.platform) {
    case "polkadot":
      return (
        <TxSubmitButtonDot
          containerId={containerId}
          label={label}
          tx={tx}
          onSubmit={onSubmit}
          onClose={onClose}
          onBack={onBack}
          disabled={disabled}
          className={className}
        >
          {children}
        </TxSubmitButtonDot>
      )
    default:
      return (
        <TxSubmitButtonFallback
          label="Unsupported transaction type"
          className={cn("w-full", className)}
        />
      )
  }
}
