import { isAccountOwned } from "@core/domains/keyring/exports"
import { ArrowDownIcon, RepeatIcon, SendIcon } from "@talismn/icons"
import { isNotNil } from "@talismn/util"
import { api } from "@ui/api"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { useCopyAddressModal } from "@ui/domains/CopyAddress"
import { usePortfolioNavigation } from "@ui/domains/Portfolio/usePortfolioNavigation"
import { useSwapModal } from "@ui/domains/Swap/hooks/useSwapModal"
import { useThemeArt } from "@ui/silt/ThemeArt"
import { SiltMonoIcon } from "@ui/theme/logos"
import { cn } from "@ui/util/cn"
import { type FC, type MouseEventHandler, useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useMatch } from "react-router-dom"

type DashboardTopActionsProps = {
  className?: string
}

export const DashboardTopActions: FC<DashboardTopActionsProps> = ({ className }) => {
  const { selectedAccounts, selectedAccount } = usePortfolioNavigation()
  const { t } = useTranslation()
  const { open: openCopyAddressModal } = useCopyAddressModal()
  const { open: openSwapModal } = useSwapModal()

  const [disableActions, disabledReason] = useMemo(() => {
    if (selectedAccount && !isAccountOwned(selectedAccount))
      return [true, t("Cannot send or receive funds on accounts that you don't own") as string]

    if (!selectedAccounts.some(isAccountOwned))
      return [true, t("Cannot send or receive funds on accounts that you don't own") as string]

    return [false, ""]
  }, [selectedAccount, t, selectedAccounts])

  const selectedAddress = useMemo(() => selectedAccount?.address, [selectedAccount?.address])

  // not located in the asset details route, so we can't use useParams
  const match = useMatch("/portfolio/tokens/:symbol")
  const symbol = useMemo(() => match?.params.symbol, [match])

  const actions = useMemo<ActionDef[]>(
    () =>
      [
        {
          label: t("Send"),
          icon: SendIcon,
          onClick: () =>
            api.sendFundsOpen({
              from: selectedAddress,
              tokenSymbol: symbol || undefined,
            }),
          disabled: disableActions,
          disabledReason,
        },
        {
          label: selectedAccount && !isAccountOwned(selectedAccount) ? t("Copy") : t("Receive"),
          icon: ArrowDownIcon,
          onClick: () =>
            openCopyAddressModal({
              address: selectedAddress,
            }),
          disabled: !selectedAccounts.length,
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
          // the subnets' prices, charts and trades; Swap is the quick exchange in a window
          onClick: () => api.dashboardOpen("/bittensor/subnets"),
          disabled: false,
        },
      ].filter(isNotNil),
    [
      t,
      disableActions,
      disabledReason,
      selectedAccount,
      selectedAccounts.length,
      selectedAddress,
      symbol,
      openCopyAddressModal,
      openSwapModal,
    ]
  )

  return (
    <div
      className={cn(
        "flex w-full max-w-full items-center justify-between gap-8 overflow-hidden",
        className
      )}
    >
      <div
        className="flex grow flex-wrap justify-start gap-4 overflow-hidden"
        data-testid="top-actions-buttons"
      >
        {actions.map((action, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static list
          <Action key={index} {...action} />
        ))}
      </div>
    </div>
  )
}

type ActionDef = {
  label: string
  tooltip?: string
  icon: FC<{ className?: string }>
  onClick: () => void
  disabled: boolean
  disabledReason?: string
}

type ActionProps = ActionDef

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
            "pointer-events-auto flex h-14 items-center gap-4 truncate rounded-full bg-white/5 px-5 text-base text-body-secondary opacity-90 backdrop-blur-xs disabled:opacity-70",
            "enabled:hover:bg-white/10 enabled:hover:text-body",
            // on the theme's picture: the card's own colour under each label, as in the previews
            art && "bg-black-secondary/90 opacity-100 enabled:hover:bg-black-tertiary"
          )}
          onClick={handleClick}
          disabled={disabled}
        >
          <div>
            <Icon className="size-8" />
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
