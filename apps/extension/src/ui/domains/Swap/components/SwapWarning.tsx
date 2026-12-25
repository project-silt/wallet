import { AlertCircleIcon } from "@talismn/icons"
import type { FC, ReactNode } from "react"

export const SwapWarning: FC<{ children: ReactNode }> = ({ children }) => {
  return (
    <div
      role="alert"
      className="flex min-h-[48px] w-full shrink-0 items-center gap-[8px] rounded-[12px] bg-alert-warn/10 px-[12px] py-[8px]"
    >
      <AlertCircleIcon className="h-[24px] w-[24px] shrink-0 text-alert-warn" />
      <p className="text-alert-warn text-xs leading-tight [overflow-wrap:anywhere]">{children}</p>
    </div>
  )
}
