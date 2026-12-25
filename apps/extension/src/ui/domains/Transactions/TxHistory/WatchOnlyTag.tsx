import type { Account } from "@core/domains/keyring/exports"
import { isAccountOfType } from "@core/domains/keyring/exports"
import { cn } from "@ui/util/cn"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

/** Marks a watch-only account in Activity: its history is shown, but nothing can be signed for it. */
export const WatchOnlyTag: FC<{ account: Account | null | undefined; className?: string }> = ({
  account,
  className,
}) => {
  const { t } = useTranslation()
  if (!isAccountOfType(account, "watch-only")) return null
  return (
    <span
      data-testid="watch-only-tag"
      className={cn(
        "shrink-0 rounded-xs bg-grey-800 px-2 py-1 text-body-secondary text-tiny",
        className
      )}
    >
      {t("Watch-only")}
    </span>
  )
}
