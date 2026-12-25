import { BackButton } from "@ui/components/BackButton"
import { FadeIn } from "@ui/components/FadeIn"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { cn } from "@ui/util/cn"
import { type FC, type ReactNode, Suspense } from "react"

type LayoutProps = {
  withBack?: boolean
  className?: string
  children?: ReactNode
}

export const OnboardLayout: FC<LayoutProps> = ({ withBack = false, children, className }) => (
  <div className={cn("flex min-h-full w-full items-center justify-center px-8 py-12", className)}>
    {!!withBack && (
      <BackButton className="absolute top-4 left-4 z-20 bg-grey-850/50 transition-colors ease-in hover:bg-grey-800/70 sm:top-32 sm:left-32" />
    )}
    {/* Wrap in suspense to prevent bg full reset when reaching create account page (loads different translations domain) */}
    <Suspense fallback={<SuspenseTracker name="OnboardLayout.Content" />}>
      <FadeIn className="z-10 min-w-0 max-w-full duration-500">{children}</FadeIn>
    </Suspense>
  </div>
)
