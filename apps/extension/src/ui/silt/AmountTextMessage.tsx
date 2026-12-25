// SPDX-License-Identifier: GPL-3.0-or-later
import { cn } from "@ui/util/cn"
import type { FC } from "react"
import { useTranslation } from "react-i18next"
import { amountTextProblem } from "./amountText"

/** Under an amount field: why what is typed isn't an amount (BH-2). Nothing when it is fine. */
export const AmountTextMessage: FC<{ text: string; decimals?: number; className?: string }> = ({
  text,
  decimals,
  className,
}) => {
  const { t } = useTranslation()
  const problem = amountTextProblem(text, decimals)
  if (!problem) return null
  return (
    <div
      role="alert"
      data-testid="amount-text-message"
      className={cn("text-center text-alert-error text-xs leading-paragraph", className)}
    >
      {t(problem.message, problem.values)}
    </div>
  )
}
