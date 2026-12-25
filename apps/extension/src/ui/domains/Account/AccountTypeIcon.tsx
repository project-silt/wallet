import type { AccountType } from "@core/domains/keyring/exports"
import { EyeIcon, LinkIcon, UsersIcon } from "@talismn/icons"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { cn } from "@ui/util/cn"
import { type FC, useMemo } from "react"
import { useTranslation } from "react-i18next"

type AccountTypeIconProps = {
  type?: AccountType | null
  showLinked?: boolean
  className?: string
}

export const AccountTypeIcon: FC<AccountTypeIconProps> = ({ type, showLinked, className }) => {
  const { t } = useTranslation()

  const [Icon, tooltip] = useMemo(() => {
    if (!type) return [undefined, undefined]

    if (showLinked && type === "keypair") return [LinkIcon, t("Local account")]
    if (type === "watch-only") return [EyeIcon, t("Watched account")]
    if (type === "contact") return [UsersIcon, t("Contact")]

    return [undefined, undefined]
  }, [type, showLinked, t])

  if (!origin || !Icon) return null

  // wrap icon with a span as tooltip trigger needs a ref to it's children
  return (
    <Tooltip>
      <TooltipTrigger asChild className="flex flex-col justify-center">
        <span>
          <Icon className={cn(className)} />
        </span>
      </TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  )
}
