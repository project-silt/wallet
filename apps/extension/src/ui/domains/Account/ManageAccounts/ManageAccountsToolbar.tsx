import { FolderPlusIcon, PlusIcon } from "@talismn/icons"
import { api } from "@ui/api"
import type { AnalyticsPage } from "@ui/api/analytics"
import { SearchInput } from "@ui/components/SearchInput"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { useNewFolderModal } from "@ui/domains/Account/NewFolderModal"
import { PortfolioToolbarButton } from "@ui/domains/Portfolio/PortfolioToolbarButton"
import { cn } from "@ui/util/cn"
import { IS_POPUP } from "@ui/util/constants"
import { type FC, type ReactNode, useCallback } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { useManageAccounts } from "./ManageAccountsProvider"

export const ManageAccountsToolbar: FC<{
  analytics: AnalyticsPage
  className?: string
}> = ({ className }) => {
  const { t } = useTranslation()
  const { search, onSearchChange } = useManageAccounts()

  const { open: openNewFolderModal } = useNewFolderModal()

  const navigate = useNavigate()
  const addNewAccountClick = useCallback(() => {
    if (IS_POPUP) {
      api.dashboardOpen("/accounts/add")
      return window.close()
    }

    navigate("/accounts/add")
  }, [navigate])

  return (
    <div
      className={cn(
        "@container flex w-full shrink-0 items-center justify-between gap-4 overflow-hidden",
        className
      )}
    >
      <div className="flex grow items-center overflow-hidden">
        <SearchInput
          containerClassName={cn(
            "h-[2.25rem] w-full rounded-sm border border-field bg-field! px-4! text-sm ring-transparent focus-within:border-grey-700",
            "[&>button>svg]:size-10 [&>input]:text-sm [&>svg]:size-8",
            "@2xl:h-[2.75rem] @2xl:[&>input]:text-base @2xl:[&>svg]:size-10"
          )}
          placeholder={t("Search account or folder")}
          onChange={onSearchChange}
          initialValue={search}
        />
      </div>
      <ToolbarButton icon={FolderPlusIcon} onClick={openNewFolderModal} label={t("Add Folder")} />
      <ToolbarButton icon={PlusIcon} onClick={addNewAccountClick} label={t("Add Account")} />
    </div>
  )
}

const ToolbarButton: FC<{
  label?: ReactNode
  icon: FC<{ className?: string }>
  onClick: () => void
}> = ({ label, icon: Icon, onClick }) => (
  <Tooltip placement="bottom-end">
    <TooltipTrigger asChild>
      <PortfolioToolbarButton
        className={cn(
          "size-[2.25rem]",
          !IS_POPUP && "flex @2xl:h-[2.75rem] h-[2.25rem] w-auto items-center gap-3 @2xl:px-6 px-4"
        )}
        onClick={onClick}
      >
        <Icon />
        {!IS_POPUP && <div>{label}</div>}
      </PortfolioToolbarButton>
    </TooltipTrigger>
    {IS_POPUP && !label && <TooltipContent>{label}</TooltipContent>}
  </Tooltip>
)
