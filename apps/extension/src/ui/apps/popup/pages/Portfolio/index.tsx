import { useEffect, useRef } from "react"
import { useLocation } from "react-router-dom"
import { ScrollContainer } from "@ui/components/ScrollContainer"
import { SiltPortfolio } from "@ui/domains/Silt/SiltPortfolio"
import { BottomNav } from "../../components/Navigation/BottomNav"
import { NavigationDrawer } from "../../components/Navigation/NavigationDrawer"

export const Portfolio = () => {
  const scroll = useRef<HTMLDivElement>(null)
  const { pathname, search } = useLocation()
  useEffect(() => {
    scroll.current?.scrollTo({ top: 0 })
  }, [pathname, search])
  return (
  <div id="main" className="relative size-full overflow-hidden">
    <ScrollContainer ref={scroll} className="size-full overflow-hidden px-8">
      <div className="flex size-full flex-col gap-4 py-8">
        <SiltPortfolio />
        <BottomNav />
      </div>
    </ScrollContainer>
    <NavigationDrawer />
  </div>
)
}
