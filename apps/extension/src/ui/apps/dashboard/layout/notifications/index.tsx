import { useSiltSelection } from "@ui/domains/Silt/selection"

import { BraveWarningNotification } from "./BraveNotification"

const DashboardNotifications = () => {
  const { isSiltView } = useSiltSelection()
  // The Brave warning concerns upstream multichain balance services. Silt reads its pinned node.
  if (isSiltView) return null
  return (
    <div className="fixed right-0 bottom-0 left-18.5 flex flex-col px-12 md:left-43 lg:left-[20rem]">
      <BraveWarningNotification />
    </div>
  )
}

export default DashboardNotifications
