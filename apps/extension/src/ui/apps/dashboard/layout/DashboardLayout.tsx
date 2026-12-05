import "@ui/domains/Silt/portfolio.css"
import { siltSection } from "@ui/domains/Silt/selection"
import { HistoryIcon, SettingsIcon, PocketIcon } from "@talismn/icons"
import { isTruthy } from "@talismn/util"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { BuildVersionPill } from "@ui/domains/Build/BuildVersionPill"
import { TalismanWhiteLogo } from "@ui/theme/logos"
import { cn } from "@ui/util/cn"
import { type FC, type ReactNode, Suspense, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useMedia } from "react-use"
import { matchPath, useLocation, useNavigate, useSearchParams } from "react-router-dom"

import { DashboardAccountsSidebar } from "./DashboardAccountsSidebar"
import { DashboardSettingsSidebar } from "./DashboardSettingsSidebar"
import { LayoutBreadcrumb } from "./LayoutBreadcrumb"
import { DashboardNotificationsAndModals } from "./notifications/DashboardNotificationsAndModals"

// dynamic max height to apply on sidebar : max-h-[calc(100dvh-13.6rem)]
export const DashboardLayout: FC<{
  children?: ReactNode
  siltPortfolio?: boolean
  sidebar: "accounts" | "settings" | "none"
  className?: string // designed to enforce a minimum width on the layout
}> = ({ children, sidebar, className, siltPortfolio }) => {
  const { t } = useTranslation()
  const narrow = useMedia("(max-width: 899px)")
  const compactSettings = narrow && sidebar === "settings"
  return (
    <div id="main" className="h-dvh w-dvw overflow-x-auto overflow-y-scroll">
      <div className={cn("relative mx-auto w-full min-w-225 max-w-360", (siltPortfolio || sidebar === "settings") && "silt-dashboard", className)}>
        <div className={cn("flex w-full overflow-x-clip", RESPONSIVE_FLEX_SPACING)}>
          {/* Sidebar */}
          {sidebar !== "none" && !compactSettings && (
            <div className="silt-layout-sidebar w-74 shrink-0 pb-20">
              <div className="hidden h-48 w-74 shrink-0 items-center gap-4 sm:flex">
                <TalismanWhiteLogo className="h-7.5 w-[9.1982rem]" />
                <BuildVersionPill className="rounded-3xl bg-primary/5 text-primary hover:bg-primary/20" />
              </div>
              <Suspense fallback={<SuspenseTracker name="DashboardMainLayout.Sidebar" />}>
                {sidebar === "accounts" && <DashboardAccountsSidebar />}
                {sidebar === "settings" && <DashboardSettingsSidebar />}
              </Suspense>
            </div>
          )}
          {/* Main area */}
          <div className="min-w-0 grow overflow-clip pb-20">
            <div className="flex w-full flex-col items-center">
              <div className="silt-layout-nav flex h-48 w-full shrink-0 items-center justify-center">
                {(siltPortfolio || sidebar === "settings") && <TalismanWhiteLogo className="silt-small-wordmark" />}
                <HorizontalNav />
              </div>
              {compactSettings && (
                <details className="mb-6 w-full rounded-lg border border-grey-700">
                  <summary className="cursor-pointer px-6 py-4 font-semibold">{t("Settings menu")}</summary>
                  <DashboardSettingsSidebar />
                </details>
              )}
              <Suspense fallback={<SuspenseTracker name="DashboardMainLayout.Content" />}>
                <div
                  className={cn(
                    // minimum width is automatically set by the horizontal nav bar which never shrinks
                    "w-full grow animate-fade-in"
                  )}
                >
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
  "xl:gap-32 xl:px-32"
)

const NavButton: FC<{
  label: ReactNode
  icon: FC<{ className?: string }>
  route?: string | string[]
  current?: boolean
  id?: string
  className?: string
  onClick: () => void
}> = ({ label, icon: Icon, route, current, id, className, onClick }) => {
  const location = useLocation()
  const routeMatch = useMemo(() => {
    const matches = Array.isArray(route) ? route : [route].filter(isTruthy)
    return matches.some((route) => matchPath(route, location.pathname))
  }, [location.pathname, route])

  return (
    <button
      type="button"
      id={id}
      aria-current={(current ?? routeMatch) ? "page" : undefined}
      className={cn(
        "flex items-center gap-4 text-body-inactive hover:text-body-secondary",
        (current ?? routeMatch) && "text-body!",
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
  const location = useLocation()
  const inPortfolio = Boolean(matchPath("/portfolio/*", location.pathname))
  const activity = inPortfolio && searchParams.get("silt") === "activity"
  const navigate = useNavigate()

  return (
    <nav aria-label="Wallet" className="flex h-24 gap-16 rounded-lg border border-grey-700 px-8">
      <NavButton label={t("Portfolio")} current={inPortfolio && !activity} icon={PocketIcon}
        onClick={() => navigate(siltSection("overview", searchParams))} />
      <NavButton label="Recent transactions" id="silt-activity" current={activity} icon={HistoryIcon}
        onClick={() => navigate(siltSection("activity", searchParams))} />
      <NavButton label={t("Settings")} icon={SettingsIcon} route={["/settings/*", "/accounts/*"]}
        onClick={() => navigate("/settings/general")} />
    </nav>
  )
}
