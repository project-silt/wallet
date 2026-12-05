import type { AccountsCatalogTree, TreeItem } from "@core/domains/accounts/helpers.catalog"
import type { AccountType } from "@core/domains/keyring/exports"
import {
  getAccountGenesisHash,
  getAccountSignetUrl,
  isAccountPortfolio,
} from "@core/domains/keyring/exports"
import { CheckIcon, EyeIcon, PencilIcon, PlusIcon } from "@talismn/icons"
import { IconButton } from "@ui/components/IconButton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { AccountFolderIcon } from "@ui/domains/Account/AccountFolderIcon"
import { AccountIcon } from "@ui/domains/Account/AccountIcon"
import { useCopyToClipboard } from "@ui/hooks/useCopyToClipboard"
import { AccountsLogoStack } from "@ui/domains/Account/AccountsLogoStack"
import { AccountTypeIcon } from "@ui/domains/Account/AccountTypeIcon"
import { Address } from "@ui/domains/Account/Address"
import { AllAccountsIcon } from "@ui/domains/Account/AllAccountsIcon"
import { isSiltAccount } from "@ui/domains/Silt/selection"
import { usePortfolioNavigation } from "@ui/domains/Portfolio/usePortfolioNavigation"
import { useAnalytics } from "@ui/hooks/useAnalytics"
import { useAccounts, useAccountsCatalog } from "@ui/state/accounts"
import { cn } from "@ui/util/cn"
import { shortenAddress } from "@ui/util/shortenAddress"
import { type FC, Fragment, type ReactNode, useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate, useSearchParams } from "react-router-dom"

export const DashboardAccountsSidebar: FC = () => {
  return (
    <div className="rounded-lg bg-grey-900">
      <Accounts />
    </div>
  )
}

const Accounts = () => {
  const { t } = useTranslation()

  const { currentFolder, treeName } = usePortfolioNavigation()
  const accounts = useAccounts()
  const catalog = useAccountsCatalog()

  const [allPortfolioOptions, allWatchedOptions] = useMemo((): [
    AccountOption[],
    AccountOption[],
  ] => {
    const [portfolioTree, watchedTree] = (() => {
      if (currentFolder && treeName === "portfolio")
        return [[currentFolder, ...currentFolder.tree], []]
      if (currentFolder && treeName === "watched")
        return [[], [currentFolder, ...currentFolder.tree]]
      return [catalog.portfolio, catalog.watched]
    })()

    // Local Silt balances are denominated on the node and have no fiat feed.
    const unpriced = new Set(accounts.filter(isSiltAccount).map((account) => account.address))
    const treeItemToOption =
      (treeName: AccountsCatalogTree) =>
      (item: TreeItem): AccountOption | null => {
        const account =
          item.type === "account"
            ? accounts.find((account) => isSiltAccount(account) && account.address === item.address)
            : undefined

        if (item.type === "account" && !account) return null

        return item.type === "account"
          ? {
              type: "account",
              name: account?.name ?? t("Unknown Account"),
              address: item.address,
              genesisHash: getAccountGenesisHash(account),
              accountType: account?.type,
              isPortfolio: isAccountPortfolio(account),
              signetUrl: getAccountSignetUrl(account),
            }
          : {
              type: "folder",
              treeName,
              id: item.id,
              name: item.name,
              addresses: item.tree.map((account) => account.address).filter(address => unpriced.has(address)),
            }
      }

    const filterEmptyFolders = (option: AccountOption | null): option is AccountOption =>
      !!option && (option.type !== "folder" || !!option.addresses.length)

    return [
      portfolioTree.map(treeItemToOption("portfolio")).filter(filterEmptyFolders),
      watchedTree.map(treeItemToOption("watched")).filter(filterEmptyFolders),
    ]
  }, [currentFolder, treeName, catalog, accounts, t])

  const { genericEvent } = useAnalytics()
  const navigate = useNavigate()

  const handleManageAccountsClick = useCallback(() => {
    genericEvent("goto manage accounts", { from: "sidebar" })
    navigate("/settings/accounts")
  }, [genericEvent, navigate])

  const handleAddAccountClick = useCallback(() => {
    genericEvent("goto add account", { from: "sidebar" })
    navigate("/accounts/add")
  }, [genericEvent, navigate])

  return (
    <div className="flex w-full flex-col gap-8 p-8" data-testid="sidebar-account-list">
      <div className="flex h-16 shrink-0 items-center">
        <div className="grow pl-4 font-bold text-[1.25rem]">{t("Accounts")}</div>
        <Tooltip>
          <TooltipTrigger asChild>
            <IconButton aria-label={t("Manage Accounts")} onClick={handleManageAccountsClick} className="p-3">
              <PencilIcon className="size-10" />
            </IconButton>
          </TooltipTrigger>
          <TooltipContent>{t("Manage Accounts")}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <IconButton aria-label={t("Add Account")} onClick={handleAddAccountClick} className="p-3">
              <PlusIcon className="size-10" />
            </IconButton>
          </TooltipTrigger>
          <TooltipContent>{t("Add Account")}</TooltipContent>
        </Tooltip>
      </div>
      <div className="h-0.5 bg-grey-800"></div>
      <TreeAccounts options={allPortfolioOptions} showAllAccounts />
      {!!allWatchedOptions.length && (
        <>
          {!!allPortfolioOptions.length && <div className="h-0.5 bg-grey-800"></div>}
          <div className="flex items-center gap-4">
            <EyeIcon />
            <div className="text-sm">{t("Followed only")}</div>
          </div>
          <TreeAccounts options={allWatchedOptions} />
        </>
      )}
    </div>
  )
}

type FolderAccountOption = {
  type: "folder"
  treeName: string
  id: string
  name: string
  addresses: string[]
}

type AccountAccountOption = {
  type: "account"
  name: string
  address: string
  genesisHash?: `0x${string}` | null
  accountType?: AccountType
  isPortfolio?: boolean
  signetUrl?: string
}

type AccountOption = FolderAccountOption | AccountAccountOption

const TreeAccounts: FC<{
  options: AccountOption[]
  showAllAccounts?: boolean
}> = ({ options, showAllAccounts }) => {
  return (
    <div className="flex w-full flex-col gap-2">
      {showAllAccounts && <AllAccountsOption />}
      {options.map((option) => (
        <Fragment key={option.type === "folder" ? option.id : option.address}>
          {option.type === "account" ? (
            <AccountOption option={option} />
          ) : (
            <FolderOption option={option} />
          )}
        </Fragment>
      ))}
    </div>
  )
}

const AccountOption = ({ option }: { option: AccountAccountOption }) => {
  const copy = useCopyToClipboard()
  const [searchParams, updateSearchParams] = useSearchParams()

  const handleClick = useCallback(() => {
    searchParams.delete("folder")
    searchParams.set("account", option.address)
    searchParams.delete("silt")
    updateSearchParams(searchParams, { replace: true })
  }, [option.address, searchParams, updateSearchParams])

  const isSelected = useMemo(() => {
    return searchParams.get("account") === option.address
  }, [option.address, searchParams])

  return (
    <div className="group relative w-full rounded-[12px] hover:bg-grey-750">
      <SidebarButtonBase
        label={
          <div className="flex w-full items-center gap-2">
            <div className="truncate">{option.name ?? shortenAddress(option.address)}</div>
            <AccountTypeIcon className="shrink-0 text-primary" type={option.accountType} />
          </div>
        }
        logo={<div className="size-20 shrink-0"></div>}
        fiat={<Address address={option.address} genesisHash={option.genesisHash} noTooltip startCharCount={6} endCharCount={6} />}
        isSelected={isSelected}
        onClick={handleClick}
        right={null}
      />

      {/* Absolute positioning based on parent, to prevent a "button inside a button" situation*/}
      <button type="button" aria-label={`Copy address for ${option.name}`}
        onClick={() => copy(option.address)} className="absolute top-4 left-4 text-3xl">
        <AccountIcon address={option.address} />
      </button>
    </div>
  )
}

const FolderOption = ({ option }: { option: FolderAccountOption }) => {
  const [searchParams, updateSearchParams] = useSearchParams()

  const handleClick = useCallback(() => {
    searchParams.delete("account")
    searchParams.set("folder", option.id)
    searchParams.delete("silt")
    updateSearchParams(searchParams, { replace: true })
  }, [option.id, searchParams, updateSearchParams])

  const isSelected = useMemo(() => {
    return searchParams.get("folder") === option.id
  }, [option.id, searchParams])

  return (
    <SidebarButtonBase
      label={option.name}
      logo={<AccountFolderIcon />}
      fiat={accountCount(option.addresses.length)}
      isSelected={isSelected}
      onClick={handleClick}
      right={<AccountsLogoStack addresses={option.addresses} />}
    />
  )
}

const accountCount = (count: number) => (count === 1 ? "1 account" : `${count} accounts`)

const AllAccountsOption = () => {
  const { t } = useTranslation()
  const accounts = useAccounts()
  const saved = accounts.filter(isSiltAccount)

  const [searchParams, updateSearchParams] = useSearchParams()

  const handleClick = useCallback(() => {
    searchParams.delete("account")
    searchParams.delete("folder")
    searchParams.delete("silt")
    updateSearchParams(searchParams, { replace: true })
  }, [searchParams, updateSearchParams])

  const isSelected = useMemo(() => {
    return !searchParams.get("account") && !searchParams.get("folder")
  }, [searchParams])

  return (
    <SidebarButtonBase
      label={t("All Accounts")}
      logo={<AllAccountsIcon />}
      fiat={accountCount(saved.length)}
      isSelected={isSelected}
      onClick={handleClick}
      right={null}
    />
  )
}

const SidebarButtonBase: FC<{
  logo: ReactNode
  label: ReactNode
  fiat: ReactNode
  right?: ReactNode
  isSelected: boolean
  onClick: () => void
}> = ({ logo, label, fiat, right, isSelected, onClick }) => {
  return (
    <button
      type="button"
      className={cn(
        "flex h-28 w-full items-center gap-4 rounded-[12px] px-4 text-left hover:bg-grey-750",
        isSelected && "bg-grey-800"
      )}
      onClick={onClick}
    >
      <div className="size-20 text-3xl">{logo}</div>
      <div className="flex grow flex-col justify-center gap-1 overflow-hidden">
        <div className="truncate text-grey-300">{label}</div>
        <div className="truncate text-grey-500 text-xs">{fiat}</div>
      </div>
      <div>
        {isSelected ? (
          <div className="flex size-10 items-center justify-center rounded-full bg-primary text-black text-xs">
            <CheckIcon />
          </div>
        ) : (
          right
        )}
      </div>
    </button>
  )
}
