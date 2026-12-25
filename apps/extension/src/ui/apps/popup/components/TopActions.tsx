import { ArrowDownIcon, RepeatIcon, SendIcon } from "@talismn/icons"
import { isNotNil } from "@talismn/util"
import { api } from "@ui/api"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { useCopyAddressModal } from "@ui/domains/CopyAddress"
import { useSwapModal } from "@ui/domains/Swap/hooks/useSwapModal"
import { useThemeArt } from "@ui/silt/ThemeArt"
import { useAccounts } from "@ui/state/accounts"
import { SiltMonoIcon } from "@ui/theme/logos"
import { cn } from "@ui/util/cn"
import { type FC, type MouseEventHandler, useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"

type TopActionsProps = {
  disabled?: boolean
}

export const TopActions = ({ disabled }: TopActionsProps) => {
  const { t } = useTranslation()
  const { open: openCopyAddressModal } = useCopyAddressModal()
  const { open: openSwapModal } = useSwapModal()
  const ownedAccounts = useAccounts("owned")

  const { disableActions, disabledReason } = useMemo(() => {
    const disableActions = disabled || !ownedAccounts.length
    const disabledReason = disableActions ? t("Add an account to send or receive funds") : undefined
    return { disableActions, disabledReason }
  }, [disabled, ownedAccounts.length, t])

  const topActions = useMemo<ActionProps[]>(
    () =>
      [
        {
          label: t("Send"),
          icon: SendIcon,
          onClick: () => api.sendFundsOpen().then(() => window.close()),
          disabled: disableActions,
          disabledReason,
        },
        {
          label: t("Receive"),
          icon: ArrowDownIcon,
          onClick: () => openCopyAddressModal(),
          disabled: disableActions,
          disabledReason,
        },
        {
          label: t("Swap"),
          icon: RepeatIcon,
          onClick: () => openSwapModal({}),
          disabled: disableActions,
          disabledReason,
        },
        {
          label: t("Markets"),
          icon: SiltMonoIcon,
          // Markets: the subnets' prices, charts and trades; Swap is the quick exchange in a window
          onClick: () => api.dashboardOpen("/bittensor/subnets").then(() => window.close()),
          disabled: false,
        },
      ].filter(isNotNil),
    [disableActions, disabledReason, openCopyAddressModal, openSwapModal, t]
  )

  return (
    <div className="flex w-full items-center justify-between">
      <div className="flex justify-center gap-4">
        {topActions.map((action, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static list
          <Action key={index} {...action} />
        ))}
      </div>
    </div>
  )
}

type ActionProps = {
  label: string
  tooltip?: string
  icon: FC<{ className?: string }>
  onClick: () => void
  disabled: boolean
  disabledReason?: string
}

const Action: FC<ActionProps> = ({
  label,
  tooltip,
  icon: Icon,
  onClick,
  disabled,
  disabledReason,
}) => {
  const art = useThemeArt()
  const handleClick: MouseEventHandler<HTMLButtonElement> = useCallback(
    (event) => {
      event.stopPropagation()
      onClick()
    },
    [onClick]
  )

  return (
    <Tooltip placement="bottom-start">
      <TooltipTrigger asChild>
        <button
          type="button"
          className={cn(
            "pointer-events-auto flex h-10 items-center gap-2 rounded-full bg-white/5 px-3 text-body-secondary text-tiny opacity-90 backdrop-blur-xs",
            "enabled:hover:bg-white/10 enabled:hover:text-body",
            // on the theme's picture: the card's own colour under each label, as in the previews
            art && "bg-black-secondary/90 opacity-100 enabled:hover:bg-black-tertiary"
          )}
          onClick={handleClick}
          disabled={disabled}
        >
          <div>
            <Icon className="size-6" />
          </div>
          <div>{label}</div>
        </button>
      </TooltipTrigger>
      {(!!disabledReason || !!tooltip) && (
        <TooltipContent>{disabledReason || tooltip}</TooltipContent>
      )}
    </Tooltip>
  )
}
