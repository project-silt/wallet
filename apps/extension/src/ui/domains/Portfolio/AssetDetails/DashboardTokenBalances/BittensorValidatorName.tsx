import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { Address } from "@ui/domains/Account/Address"
import { ValidatorLabel } from "@ui/domains/Staking/shared/ValidatorLabel"
import { useBittensorValidator } from "@ui/state/bittensor"
import { useShortAddress } from "@ui/state/siltAddresses"
import { cn } from "@ui/util/cn"
import type { FC } from "react"

export const BittensorValidatorName: FC<{
  hotkey: string | null | undefined
  prefix?: string
  noTooltip?: boolean
  className?: string
}> = ({ hotkey, prefix, noTooltip, className }) => {
  const { status, data: validator } = useBittensorValidator(hotkey)
  const short = useShortAddress(hotkey)

  if (!hotkey) return null

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("flex min-w-0", status === "loading" && "animate-pulse", className)}>
          {/* its full address is in the tooltip */}
          {!!prefix && <span className="shrink-0 whitespace-pre">{prefix}</span>}
          <ValidatorLabel text={validator?.label ?? (status === "loading" ? "…" : short)} />
        </span>
      </TooltipTrigger>
      {!noTooltip && (
        <TooltipContent>
          <Address address={hotkey} noShorten noTooltip />
        </TooltipContent>
      )}
    </Tooltip>
  )
}
