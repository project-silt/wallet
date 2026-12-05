import { ChevronRightIcon } from "@talismn/icons"
import { cn } from "@ui/util/cn"
import { type FC, Fragment, type ReactNode, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { NavLink, type To, useLocation } from "react-router-dom"

const useBreadcrumbItems = (): Partial<Record<string, BreadcrumbItemProps[]>> => {
  const { t } = useTranslation()
  const location = useLocation()

  // this array contains all entries, instead of being a tree
  // this allows for route structures to be more flexible (ex: account add paths are not under /settings/accounts)
  return useMemo(() => {
    // reusables
    const settings = { label: t("Settings"), to: "/settings/general" }
    const accounts = { label: t("Accounts"), to: "/settings/accounts" }
    const accountsAdd = {
      label: t("Add Account"),
      to: "/accounts/add",
    }
    const securityAndPrivacy = {
      label: t("Security & Privacy"),
      to: "/settings/security-privacy-settings",
    }
    return {
      "/settings/accounts": [settings, accounts],
      "/accounts/add": [settings, accounts, accountsAdd],
      "/settings/general": [settings],
      "/settings/general/language": [settings, { label: t("Language"), to: "/settings/general/language" }],
      "/settings/mnemonics": [settings, { label: t("Recovery Phrases"), to: "/settings/mnemonics" }],
      "/settings/security-privacy-settings": [settings, securityAndPrivacy],
      "/settings/security-privacy-settings/autolock": [
        settings, securityAndPrivacy, { label: t("Auto-lock Timer"), to: location.pathname },
      ],
      "/settings/security-privacy-settings/change-password": [
        settings, securityAndPrivacy, { label: t("Change Password"), to: location.pathname },
      ],
      "/settings/network": [settings, { label: "Silt Network", to: location.pathname }],
      "/settings/about": [settings, { label: t("About"), to: location.pathname }],
    }
  }, [location.pathname, t])
}

const useBreadcrumb = () => {
  const breadcrumbItems = useBreadcrumbItems()
  const location = useLocation()

  return useMemo(() => {
    let path = location.pathname
    while (!breadcrumbItems[path] && path.includes("/")) path = path.slice(0, path.lastIndexOf("/"))
    return breadcrumbItems[path] ?? null
  }, [breadcrumbItems, location])
}

export const LayoutBreadcrumb: FC<{
  className?: string
}> = ({ className }) => {
  const items = useBreadcrumb()

  if (!items) return null

  return (
    <div
      className={cn(
        "mb-6 flex max-w-full items-center gap-1 overflow-hidden text-body-inactive text-xs",
        className
      )}
    >
      {items.map(({ label, to }, index) => {
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: static list
          <Fragment key={index}>
            <BreadcrumbItem label={label} to={to} selected={index === items.length - 1} />
            {index < items.length - 1 && <ChevronRightIcon />}
          </Fragment>
        )
      })}
    </div>
  )
}

type BreadcrumbItemProps = {
  label: ReactNode
  to: To
}

const BreadcrumbItem: FC<BreadcrumbItemProps & { selected: boolean }> = ({
  label,
  to,
  selected,
}) => {
  return (
    <NavLink
      to={to}
      className={cn(
        "flex items-center gap-4 truncate font-normal hover:text-body-secondary",
        selected && "font-medium text-body-secondary!"
      )}
    >
      {label}
    </NavLink>
  )
}
