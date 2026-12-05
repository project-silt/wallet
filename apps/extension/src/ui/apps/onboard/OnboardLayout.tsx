import type { AnalyticsPage } from "@ui/api/analytics"
import { BackButton } from "@ui/components/BackButton"
import { FadeIn } from "@ui/components/FadeIn"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { cn } from "@ui/util/cn"
import { type FC, type ReactNode, Suspense } from "react"

type LayoutProps = {
  withBack?: boolean
  children?: ReactNode
  analytics?: AnalyticsPage
}

export const OnboardLayout: FC<LayoutProps> = ({
  analytics,
  withBack = false,
  children,
}) => (
  <div className={cn("flex min-h-dvh w-full min-w-0 items-center justify-center px-8 py-10", withBack && "pt-28 sm:py-10")}>
    {!!withBack && (
      <BackButton
        className="absolute top-4 left-4 z-20 bg-grey-850/50 transition-colors ease-in hover:bg-grey-800/70 sm:top-32 sm:left-32"
        analytics={analytics}
      />
    )}
    {/* Wrap in suspense to prevent bg full reset when reaching create account page (loads different translations domain) */}
    <Suspense fallback={<SuspenseTracker name="OnboardLayout.Content" />}>
      <FadeIn className="z-10 min-w-0 max-w-full duration-500">{children}</FadeIn>
    </Suspense>
  </div>
)
