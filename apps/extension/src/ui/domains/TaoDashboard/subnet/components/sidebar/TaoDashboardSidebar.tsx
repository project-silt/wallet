import {
  type NavTabConfig,
  TaoDashboardNavTabs,
} from "@ui/domains/TaoDashboard/shared/TaoDashboardNavTabs"
import { cn } from "@ui/util/cn"

import { type FC, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { TabPositions } from "./TabPositions"
import { TabValidators } from "./TabValidators"

type TabType = "positions" | "validators"

export const TaoDashboardSidebar: FC<{
  netuid: number
  className?: string
}> = ({ netuid, className }) => {
  const [activeTab, setActiveTab] = useState<TabType>("positions")

  return (
    <div className={cn("flex size-full flex-col gap-6 overflow-hidden rounded-lg", className)}>
      <TabSelector activeTab={activeTab} onTabChange={setActiveTab} />
      {/* as tall as what is in it, so a short list leaves no empty card */}
      <div className="min-h-0 w-full shrink overflow-hidden">
        <TabContent netuid={netuid} activeTab={activeTab} />
      </div>
    </div>
  )
}

const TabSelector: FC<{
  activeTab: TabType
  onTabChange: (tab: TabType) => void
}> = ({ activeTab, onTabChange }) => {
  const { t } = useTranslation()

  const tabs = useMemo<NavTabConfig<TabType>[]>(
    () => [
      { value: "positions", label: t("My positions") },
      { value: "validators", label: t("Validators") },
    ],
    [t]
  )

  return <TaoDashboardNavTabs tabs={tabs} selected={activeTab} onSelect={onTabChange} />
}

const TabContent: FC<{
  netuid: number
  activeTab: TabType
}> = ({ netuid, activeTab }) => {
  switch (activeTab) {
    case "positions":
      return <TabPositions netuid={netuid} />
    case "validators":
      return <TabValidators netuid={netuid} />
  }
}
