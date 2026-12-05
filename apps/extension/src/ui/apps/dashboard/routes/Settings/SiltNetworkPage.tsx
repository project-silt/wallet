import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { SiltNetworkSettings } from "@ui/domains/Silt/SiltPortfolio"

export const SiltNetworkPage = () => (
  <DashboardLayout sidebar="settings">
    <SiltNetworkSettings />
  </DashboardLayout>
)
