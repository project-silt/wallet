import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { PortfolioNavigationProvider } from "@ui/domains/Portfolio/usePortfolioNavigation"
import { SiltPortfolio } from "@ui/domains/Silt/SiltPortfolio"

export const PortfolioRoutes = () => (
  <PortfolioNavigationProvider>
    <DashboardLayout sidebar="accounts" siltPortfolio>
      <SiltPortfolio />
    </DashboardLayout>
  </PortfolioNavigationProvider>
)
