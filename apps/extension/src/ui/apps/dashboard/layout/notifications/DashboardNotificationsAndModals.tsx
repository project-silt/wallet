import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { AccountExportModal } from "@ui/domains/Account/AccountExportModal"
import { AccountRemoveModal } from "@ui/domains/Account/AccountRemoveModal"
import { AccountRenameModal } from "@ui/domains/Account/AccountRenameModal"
import { DeleteFolderModal } from "@ui/domains/Account/DeleteFolderModal"
import { RenameFolderModal } from "@ui/domains/Account/RenameFolderModal"
import { MigratePasswordModal } from "@ui/domains/Settings/MigratePassword/MigratePasswordModal"
import { Suspense, useEffect, useState } from "react"

import { OnboardingToast } from "./OnboardingToast"

export const DashboardNotificationsAndModals = () => {
  const [shouldRender, setShouldRender] = useState(false)

  useEffect(() => {
    // delay the display of modals to prevent slowing down the initial render
    const timeout = setTimeout(() => {
      setShouldRender(true)
    }, 100)

    return () => {
      clearTimeout(timeout)
    }
  }, [])

  if (!shouldRender) return null

  return (
    <Suspense fallback={<SuspenseTracker name="DashboardNotificationsAndModals" />}>
      <AccountExportModal />
      <AccountRemoveModal />
      <AccountRenameModal />
      <RenameFolderModal />
      <DeleteFolderModal />
      <MigratePasswordModal />
      <OnboardingToast />
    </Suspense>
  )
}
