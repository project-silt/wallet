import { SapiSendButton } from "@ui/domains/Transactions/SapiSendButton"
import type { FC } from "react"

import type { TxSubmitButtonProps } from "./types"

export const TxSubmitButtonDot: FC<TxSubmitButtonProps<"polkadot">> = ({
  tx,
  containerId,
  label,
  className,
  disabled,
  onSubmit,
  onClose,
  onBack,
  children,
}) => (
  <SapiSendButton
    containerId={containerId}
    label={label}
    onSubmitted={onSubmit}
    payload={tx.payload}
    onClose={onClose}
    onBack={onBack}
    className={className}
    disabled={disabled}
    isTransfer
  >
    {children}
  </SapiSendButton>
)
