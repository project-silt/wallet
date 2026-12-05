import { cn } from "@ui/util/cn"
import type { ReactNode } from "react"

type OnboardDialogProps = {
  title?: string
  children: ReactNode
  className?: string
}

export const OnboardDialog = ({ title, children, className }: OnboardDialogProps) => (
  <div className={cn("flex w-150 max-w-full flex-col items-center gap-12", className)}>
    <div
      className={cn(
        "transform-gpu bg-body/5 backdrop-blur-xl",
        "flex w-full flex-col gap-10 rounded-lg p-8 sm:gap-16 sm:p-16 text-left"
      )}
    >
      {title && <div className="text-white text-xl">{title}</div>}
      <div className={`text-body-secondary`}>{children}</div>
    </div>
  </div>
)
