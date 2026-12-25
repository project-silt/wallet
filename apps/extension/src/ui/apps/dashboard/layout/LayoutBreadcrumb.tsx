import { ChevronRightIcon } from "@talismn/icons"
import type { MethodType } from "@ui/domains/Account/AccountAdd/context"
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
    const accountsAdd = (methodType?: MethodType) => ({
      label: t("Add account"),
      to: `/accounts/add${methodType ? `?methodType=${methodType}` : ""}`,
    })
    const securityAndPrivacy = {
      label: t("Security and privacy"),
      to: "/settings/security-privacy-settings",
    }
    const networksAndTokens = { label: t("Networks and tokens"), to: "/settings/networks-tokens" }

    return {
      "/settings/accounts": [settings, accounts],
      "/accounts/add": [settings, accounts, accountsAdd()],
      "/accounts/add/derived": [
        settings,
        accounts,
        accountsAdd(),
        { label: t("New"), to: "/accounts/add/derived" },
      ],
      "/accounts/add/mnemonic": [
        settings,
        accounts,
        accountsAdd("import"),
        { label: t("Recovery words"), to: "/accounts/add/mnemonic" },
      ],
      "/accounts/add/mined": [
        settings,
        accounts,
        accountsAdd("import"),
        { label: t("Mining account"), to: "/accounts/add/mined" },
      ],
      "/accounts/add/json": [
        settings,
        accounts,
        accountsAdd("import"),
        { label: t("Backup file"), to: "/accounts/add/json" },
      ],
      "/accounts/add/watched": [
        settings,
        accounts,
        accountsAdd("watched"),
        { label: t("Watched account"), to: "/accounts/add/watched" },
      ],

      "/settings/general": [settings, { label: t("General"), to: "/settings/general" }],
      "/settings/appearance": [settings, { label: t("Appearance"), to: "/settings/appearance" }],
      "/settings/network": [settings, { label: t("Network"), to: "/settings/network" }],
      "/settings/subnet-tools": [
        settings,
        { label: t("Subnet tools"), to: "/settings/subnet-tools" },
      ],
      "/settings/general/currency": [
        settings,
        { label: t("Currency"), to: "/settings/general/currency" },
      ],
      "/settings/address-book": [
        settings,
        { label: t("Address book"), to: "/settings/address-book" },
      ],
      "/settings/connected-sites": [
        settings,
        { label: t("Connected sites"), to: "/settings/connected-sites" },
      ],
      "/settings/mnemonics": [settings, { label: t("Recovery words"), to: "/settings/mnemonics" }],
      "/settings/security-privacy-settings": [settings, securityAndPrivacy],
      "/settings/security-privacy-settings/autolock": [
        settings,
        securityAndPrivacy,
        { label: t("Auto-lock timer"), to: "/settings/security-privacy-settings/autolock" },
      ],
      "/settings/security-privacy-settings/change-password": [
        settings,
        securityAndPrivacy,
        { label: t("Change password"), to: "/settings/security-privacy-settings/change-password" },
      ],
      "/settings/networks-tokens": [settings, networksAndTokens],
      "/settings/networks-tokens/asset-discovery": [
        settings,
        networksAndTokens,
        { label: t("Asset discovery"), to: "/settings/networks-tokens/asset-discovery" },
      ],
      "/settings/networks-tokens/networks": [
        settings,
        networksAndTokens,
        { label: t("Networks"), to: "/settings/networks-tokens/networks" },
      ],
      "/settings/networks-tokens/networks/add": [
        settings,
        networksAndTokens,
        { label: t("Networks"), to: "/settings/networks-tokens/networks" },
        { label: t("Add network"), to: location.pathname },
      ],
      "/settings/networks-tokens/network": [
        settings,
        networksAndTokens,
        { label: t("Networks"), to: "/settings/networks-tokens/networks" },
        { label: t("Edit network"), to: location.pathname },
      ],
      "/settings/networks-tokens/tokens": [
        settings,
        networksAndTokens,
        { label: t("Tokens"), to: "/settings/networks-tokens/tokens" },
      ],
      "/settings/networks-tokens/qr-metadata": [
        settings,
        networksAndTokens,
        { label: t("Polkadot vault metadata"), to: "/settings/networks-tokens/qr-metadata" },
      ],
      "/settings/about": [settings, { label: t("About"), to: "/settings/about" }],
      "/settings/analytics": [settings, { label: t("Usage settings"), to: "/settings/analytics" }],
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
