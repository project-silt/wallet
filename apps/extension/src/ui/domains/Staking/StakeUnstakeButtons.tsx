import type { Balances } from "@talismn/balances"
import { DownloadIcon, ZapOffIcon, ZapPlusIcon } from "@talismn/icons"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { cn } from "@ui/util/cn"
import type { FC, MouseEventHandler } from "react"
import { useTranslation } from "react-i18next"

import { useBondButton } from "./Bond/hooks/useBondButton"
import { usePayoutButton } from "./Payout/usePayoutButton"
import { useUnbondButton } from "./Unbond/useUnbondButton"

export const StakeUnstakeButtons: FC<{
  balances: Balances
}> = ({ balances }) => {
  const { t } = useTranslation()

  const { canBond, onClick: onStakeClick } = useBondButton({ balances })
  const { canUnbond, onClick: onUnstakeClick } = useUnbondButton({ balances })

  const { canPayOut, onClick: onPayoutClick } = usePayoutButton({ balances })

  if (!canBond && !canUnbond) return null

  return (
    <div className="flex items-center gap-4">
      <RoundButton
        ariaLabel={t("Stake")}
        enabled={canBond}
        onClick={onStakeClick}
        icon={ZapPlusIcon}
        disabledTooltip={t("Cannot stake")}
      />
      <RoundButton
        ariaLabel={t("Unstake")}
        enabled={canUnbond}
        onClick={onUnstakeClick}
        icon={ZapOffIcon}
        disabledTooltip={t("No staked balance")}
      />
      {canPayOut && (
        <RoundButton
          ariaLabel={t("Pay out rewards")}
          enabled
          onClick={onPayoutClick}
          icon={DownloadIcon}
          disabledTooltip=""
        />
      )}
    </div>
  )
}

const RoundButton: FC<{
  ariaLabel: string
  enabled: boolean
  onClick: MouseEventHandler<HTMLButtonElement> | null
  icon: React.ElementType
  disabledTooltip: string
}> = ({ ariaLabel, enabled, onClick, icon: Icon, disabledTooltip }) => {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          disabled={!enabled}
          onClick={enabled ? (onClick ?? undefined) : undefined}
          className={cn(
            "inline-flex size-14 items-center justify-center rounded-full",
            enabled
              ? "bg-primary/10 text-primary hover:bg-primary/20"
              : "cursor-not-allowed bg-grey-800/50 text-body-disabled"
          )}
        >
          <Icon className="size-8" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{enabled ? ariaLabel : disabledTooltip}</TooltipContent>
    </Tooltip>
  )
}
