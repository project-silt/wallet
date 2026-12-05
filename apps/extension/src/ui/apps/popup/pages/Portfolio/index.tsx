import { SiltPortfolio } from "@ui/domains/Silt/SiltPortfolio"
import { useSiltSelection } from "@ui/domains/Silt/selection"
import { PortfolioNavigationProvider } from "@ui/domains/Portfolio/usePortfolioNavigation"
import { ScrollContainer } from "@ui/components/ScrollContainer"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { PortfolioContainer } from "@ui/domains/Portfolio/PortfolioContainer"
import BraveWarningPopupBanner from "@ui/domains/Settings/BraveWarning/BraveWarningPopupBanner"
import MigratePasswordAlert from "@ui/domains/Settings/MigratePasswordAlert"
import { cn } from "@ui/util/cn"
import { type FC, type PropsWithChildren, Suspense, useEffect, useRef } from "react"
import { Route, Routes, useLocation } from "react-router-dom"

import { BottomNav } from "../../components/Navigation/BottomNav"
import { NavigationDrawer } from "../../components/Navigation/NavigationDrawer"
import { PortfolioAccounts } from "./PortfolioAccounts"
import { PortfolioAsset } from "./PortfolioAsset"
import { PortfolioAssets } from "./PortfolioAssets"
import { PortfolioDefi } from "./PortfolioDefi"
import { PortfolioNftCollection } from "./PortfolioNftCollection"

const PortfolioRoutes = () => (
  <>
    <Routes>
      <Route path="tokens" element={<PortfolioAssets />} />
      <Route path="tokens/:symbol" element={<PortfolioAsset />} />
      <Route path="nfts/:collectionId" element={<PortfolioNftCollection />} />
      <Route path="nfts" element={<PortfolioAssets />} />
      <Route path="defi" element={<PortfolioDefi />} />
      <Route path="*" element={<PortfolioAccounts />} />
    </Routes>
    <Suspense fallback={<SuspenseTracker name="HasAccountsPortfolioContent" />}>
      <BraveWarningPopupBanner />
      <MigratePasswordAlert />
    </Suspense>
  </>
)

const Content: FC<PropsWithChildren> = ({ children }) => {
  //scrollToTop on location change
  const scrollableRef = useRef<HTMLDivElement>(null)
  const location = useLocation()

  // biome-ignore lint/correctness/useExhaustiveDependencies: legacy
  useEffect(() => {
    scrollableRef.current?.scrollTo(0, 0)
  }, [location.pathname])

  return (
    <ScrollContainer ref={scrollableRef} className={cn("size-full overflow-hidden px-8")}>
      {children}
    </ScrollContainer>
  )
}

export const Portfolio = () => {
  const { isSiltView } = useSiltSelection()
  const content = (
    <div id="main" className="relative size-full overflow-hidden">
      <Content>
        <div className="flex size-full flex-col gap-4 py-8">
          {isSiltView ? <SiltPortfolio /> : <PortfolioRoutes />}
          <BottomNav />
        </div>
      </Content>
      <NavigationDrawer />
    </div>
  )
  return isSiltView ? (
    <PortfolioNavigationProvider>{content}</PortfolioNavigationProvider>
  ) : (
    <PortfolioContainer renderWhileLoading>{content}</PortfolioContainer>
  )
}
