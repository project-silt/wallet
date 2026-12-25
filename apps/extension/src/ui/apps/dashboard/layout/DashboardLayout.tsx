import { HistoryIcon, SettingsIcon } from "@talismn/icons"
import { isTruthy } from "@talismn/util"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { BuildVersionPill } from "@ui/domains/Build/BuildVersionPill"
import { NetworkPill } from "@ui/domains/Silt/NetworkPill"
import { SiltMonoIcon, SiltWhiteLogo } from "@ui/theme/logos"
import { cn } from "@ui/util/cn"
import { type FC, type ReactNode, Suspense, useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { matchPath, useLocation, useNavigate, useSearchParams } from "react-router-dom"

import { DashboardAccountsSidebar } from "./DashboardAccountsSidebar"
import { DashboardSettingsSidebar } from "./DashboardSettingsSidebar"
import { LayoutBreadcrumb } from "./LayoutBreadcrumb"
import { DashboardNotificationsAndModals } from "./notifications/DashboardNotificationsAndModals"

// dynamic max height to apply on sidebar : max-h-[calc(100dvh-13.6rem)]
export const DashboardLayout: FC<{
  children?: ReactNode
  sidebar: "accounts" | "settings" | "none"
}> = ({ children, sidebar }) => {
  return (
    <div id="main" className="h-dvh w-dvw overflow-x-auto overflow-y-scroll">
      <div className="relative mx-auto w-full max-w-360">
        {/* without a sidebar the page is one column, under the same header as every other page */}
        {sidebar === "none" && (
          <div className={cn("flex w-full overflow-x-clip", RESPONSIVE_FLEX_SPACING)}>
            <div className="w-74 shrink-0 max-[900px]:w-[30vw]">
              <Brand />
            </div>
            <div className="flex h-48 min-w-0 grow items-center justify-center">
              <HorizontalNav />
            </div>
          </div>
        )}
        <div className={cn("flex w-full overflow-x-clip", RESPONSIVE_FLEX_SPACING)}>
          {/* Sidebar */}
          {sidebar !== "none" && (
            <div className="w-74 shrink-0 pb-20 max-[900px]:w-[30vw]">
              <Brand />
              <Suspense fallback={<SuspenseTracker name="DashboardMainLayout.Sidebar" />}>
                {sidebar === "accounts" && <DashboardAccountsSidebar />}
                {sidebar === "settings" && <DashboardSettingsSidebar />}
              </Suspense>
            </div>
          )}
          {/* Main area */}
          <div className="min-w-0 grow overflow-clip pb-20">
            <div className="flex w-full flex-col items-center">
              {sidebar !== "none" && (
                <div className="flex h-48 w-full shrink-0 items-center justify-center">
                  <HorizontalNav />
                </div>
              )}
              <Suspense fallback={<SuspenseTracker name="DashboardMainLayout.Content" />}>
                <div className={cn("w-full grow animate-fade-in")}>
                  <LayoutBreadcrumb />
                  {children}
                </div>
              </Suspense>
            </div>
          </div>
        </div>
      </div>
      <DashboardNotificationsAndModals />
    </div>
  )
}

const RESPONSIVE_FLEX_SPACING = cn(
  "gap-5 px-5",
  "md:gap-10 md:px-10",
  "lg:gap-20 lg:px-20",
  "min-[1440px]:gap-32 min-[1440px]:px-32"
)

const Brand = () => (
  <div className="flex h-48 w-full shrink-0 content-center items-center gap-4 max-[900px]:flex-wrap max-[900px]:gap-y-3">
    <SiltWhiteLogo className="h-7.5 w-[9.1982rem]" />
    <BuildVersionPill className="rounded-3xl bg-primary/5 text-primary hover:bg-primary/20 max-[900px]:hidden" />
    <NetworkPill />
  </div>
)

const NavButton: FC<{
  label: ReactNode
  icon: FC<{ className?: string }>
  route?: string | string[]
  className?: string
  onClick: () => void
}> = ({ label, icon: Icon, route, className, onClick }) => {
  const location = useLocation()
  const routeMatch = useMemo(() => {
    const matches = Array.isArray(route) ? route : [route].filter(isTruthy)
    return matches.some((route) => matchPath(route, location.pathname))
  }, [location.pathname, route])

  return (
    <button
      type="button"
      className={cn(
        "flex items-center gap-4 text-body-inactive hover:text-body-secondary max-[900px]:gap-2",
        routeMatch && "text-body!",
        className
      )}
      onClick={onClick}
    >
      <Icon className="shrink-0 text-[1.25rem]" />
      <div>{label}</div>
    </button>
  )
}

const HorizontalNav = () => {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()

  const navigate = useNavigate()
  const handlePortfolioClick = useCallback(() => {
    navigate(`/portfolio/tokens${searchParams.size ? `?${searchParams}` : ""}`)
  }, [navigate, searchParams])

  const handleActivityClick = useCallback(() => {
    navigate(`/tx-history${searchParams.size ? `?${searchParams}` : ""}`)
  }, [navigate, searchParams])

  const handleSettingsClick = useCallback(() => {
    navigate("/settings/general")
  }, [navigate])

  return (
    <div className="flex h-24 gap-16 rounded-lg border border-grey-700 px-8 max-[900px]:gap-8 max-[900px]:px-6">
      <NavButton
        label={t("Portfolio")}
        onClick={handlePortfolioClick}
        icon={SiltMonoIcon}
        route="/portfolio/*"
      />
      <NavButton
        label={t("Activity")}
        onClick={handleActivityClick}
        icon={HistoryIcon}
        route="/tx-history"
      />
      <NavButton
        label={t("Settings")}
        onClick={handleSettingsClick}
        icon={SettingsIcon}
        route={["/settings/*", "/accounts/*"]}
      />
    </div>
  )
}
