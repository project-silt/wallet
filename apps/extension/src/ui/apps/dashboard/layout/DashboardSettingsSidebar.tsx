import {
  AlertCircleIcon,
  DropletIcon,
  GlobeIcon,
  LayersIcon,
  LinkIcon,
  PencilIcon,
  SecretIcon,
  ShieldIcon,
  SlidersIcon,
  UsersIcon,
} from "@talismn/icons"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { useMnemonicsAllBackedUp } from "@ui/hooks/useMnemonicsAllBackedUp"
import { useSubnetDeveloperMode } from "@ui/silt/useSubnetTools"
import { SiltMonoIcon } from "@ui/theme/logos"
import { cn } from "@ui/util/cn"
import { type FC, type ReactNode, Suspense } from "react"
import { useTranslation } from "react-i18next"
import { NavLink, type To, useMatch } from "react-router-dom"

export const DashboardSettingsSidebar = () => {
  const { t } = useTranslation()
  const subnetTools = useSubnetDeveloperMode()

  return (
    <div className={cn("rounded-lg bg-grey-900", "flex w-full flex-col gap-8 p-8 max-[900px]:p-4")}>
      <div className="flex h-16 shrink-0 items-center">
        <div className="grow pl-4 font-bold text-[1.25rem]">{t("Settings")}</div>
      </div>
      <div className="h-0.5 bg-grey-800"></div>
      <div className="flex w-full flex-col gap-2">
        <SidebarNavItem to="/settings/general" label={t("General")} icon={<SlidersIcon />} />
        <SidebarNavItem to="/settings/appearance" label={t("Appearance")} icon={<DropletIcon />} />
        <SidebarNavItem
          label={t("Manage accounts")}
          to="/settings/accounts"
          icon={<PencilIcon />}
          matchPath="/accounts/*"
        />
        <SidebarNavItem
          label={
            <span className="flex items-center gap-2">
              <span className="truncate">{t("Recovery words")}</span>
              <Suspense fallback={<SuspenseTracker name="SettingsSidebar.MnemonicNotification" />}>
                <MnemonicNotification />
              </Suspense>
            </span>
          }
          to="/settings/mnemonics"
          icon={<SecretIcon />}
        />
        <SidebarNavItem
          to="/settings/address-book"
          label={t("Address book")}
          icon={<UsersIcon />}
        />
        <SidebarNavItem
          label={t("Connected sites")}
          to="/settings/connected-sites"
          icon={<LinkIcon />}
        />
        <SidebarNavItem
          label={t("Security and privacy")}
          to="/settings/security-privacy-settings"
          icon={<ShieldIcon />}
        />
        <SidebarNavItem to="/settings/network" label={t("Network")} icon={<GlobeIcon />} />
        {subnetTools && (
          <SidebarNavItem
            to="/settings/subnet-tools"
            label={t("Subnet tools")}
            icon={<LayersIcon />}
          />
        )}
        <SidebarNavItem label={t("About")} to="/settings/about" icon={<SiltMonoIcon />} />
      </div>
    </div>
  )
}

const SidebarNavItem: FC<{
  to: To
  icon: ReactNode
  label: ReactNode
  matchPath?: string
  className?: string
}> = ({ to, icon, label, matchPath, className }) => {
  const forceActive = useMatch(matchPath ?? "UNEXISTANT_PATH")

  return (
    <NavLink
      to={to}
      className={cn(
        "flex w-full items-center gap-6 overflow-hidden rounded",
        "text-body-inactive [&.active]:text-body",
        "hover:bg-grey-750 [&.active]:bg-grey-800",
        "h-28 px-6 max-[900px]:gap-4 max-[900px]:px-4 max-[900px]:text-sm",
        forceActive && "active",
        className
      )}
    >
      <span className="size-12 shrink-0 text-lg">{icon}</span>
      <span className="truncate">{label}</span>
    </NavLink>
  )
}

const MnemonicNotification = () => {
  const allBackedUp = useMnemonicsAllBackedUp()

  return !allBackedUp ? <AlertCircleIcon className="shrink-0 text-alert-warn" /> : null
}
