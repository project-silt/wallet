import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { SiltAccountForm } from "@ui/apps/onboard/routes/SiltAccount"

export const AccountAddMenu = () => (
  <DashboardLayout sidebar="settings">
    <SiltAccountForm />
  </DashboardLayout>
)
