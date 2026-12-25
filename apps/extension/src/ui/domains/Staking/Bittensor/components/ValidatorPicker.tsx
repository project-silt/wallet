import type { TokenId } from "@talismn/chaindata-provider"
import { InfoIcon, LockIcon, ToolbarSortIcon } from "@talismn/icons"
import { useVirtualizer } from "@tanstack/react-virtual"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuOptionItem,
  ContextMenuTrigger,
} from "@ui/components/ContextMenu"
import { useScrollContainer } from "@ui/components/ScrollContainer"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { AccountIcon } from "@ui/domains/Account/AccountIcon"
import { Address } from "@ui/domains/Account/Address"
import { TokensAndFiat } from "@ui/domains/Asset/TokensAndFiat"
import { ValidatorLabel } from "@ui/domains/Staking/shared/ValidatorLabel"
import { formatDailyYield, HIGH_YIELD_NOTE, isHighYield } from "@ui/silt/chain/subnetFigures"
import { compact } from "@ui/silt/format"
import { useToken } from "@ui/state/chaindata"
import { cn } from "@ui/util/cn"
import { type FC, useMemo } from "react"
import { useTranslation } from "react-i18next"

import type { BondOption as BondOptionType } from "../../hooks/bittensor/types"
import type { ValidatorSortValue } from "../utils/validatorSorting"

export const ValidatorSortMethodButton: FC<{
  method: ValidatorSortValue
  onChange: (method: ValidatorSortValue) => void
}> = ({ method, onChange }) => {
  const { t } = useTranslation()

  const sortMethods = useMemo<{ label: string; value: ValidatorSortValue }[]>(
    () => [
      { label: t("Total staked"), value: "totalStaked" },
      { label: t("Daily yield"), value: "dailyYield" },
      { label: t("Name"), value: "name" },
    ],
    [t]
  )

  const selected = useMemo(
    () => sortMethods.find((sortMethod) => sortMethod.value === method),
    [method, sortMethods]
  )

  return (
    <ContextMenu placement="bottom-end">
      <ContextMenuTrigger asChild>
        <button
          type="button"
          className="flex h-full items-center gap-4 text-nowrap rounded-sm border border-grey-850 bg-field px-[8px] py-[6px] text-body-secondary text-sm hover:bg-grey-800 hover:text-grey-300"
        >
          <div>{selected?.label}</div>
          <ToolbarSortIcon className="size-10" />
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        {sortMethods.map((sortMethod) => (
          <ContextMenuOptionItem
            key={sortMethod.value}
            label={sortMethod.label}
            selected={sortMethod.value === method}
            onClick={() => onChange(sortMethod.value)}
          />
        ))}
      </ContextMenuContent>
    </ContextMenu>
  )
}

export const ValidatorRows: FC<{
  tokenId: string
  validators: BondOptionType[]
  selectedHotkey?: string | null
  isLoading?: boolean
  /** say which hotkey is the subnet owner's */
  showOwner?: boolean
  onSelect: (hotkey: string) => void
}> = ({ tokenId, validators, selectedHotkey, isLoading, showOwner = true, onSelect }) => {
  const { ref: refContainer } = useScrollContainer()

  const virtualizer = useVirtualizer({
    count: validators.length,
    estimateSize: () => 58,
    overscan: 5,
    getScrollElement: () => refContainer.current,
  })

  if (!validators.length) return null

  return (
    <div>
      <div
        className="relative w-full"
        style={{
          height: `${virtualizer.getTotalSize()}px`,
        }}
      >
        {virtualizer.getVirtualItems().map((item) => {
          const validator = validators[item.index]
          if (!validator) return null

          return (
            <div
              key={item.key}
              className="absolute top-0 left-0 w-full"
              style={{
                height: `${item.size}px`,
                transform: `translateY(${item.start}px)`,
              }}
              data-testid="token-picker-row"
            >
              <ValidatorRow
                key={item.key}
                option={validator}
                tokenId={tokenId}
                isSelected={validator.hotkey === selectedHotkey}
                onClick={() => onSelect(validator.hotkey)}
                isLoading={isLoading}
                showOwner={showOwner}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

export const ValidatorRowSkeleton = () => {
  return (
    <div className="flex h-14.5 w-full shrink-0 items-center gap-6 px-12 pl-8 text-left">
      <div className="size-16 animate-pulse rounded-full bg-grey-750"></div>
      <div className="grow space-y-[5px]">
        <div className={"flex w-full justify-between font-bold text-body text-sm"}>
          <div>
            <div className="inline-block h-7 w-56 animate-pulse rounded-xs bg-grey-750"></div>
          </div>
          <div>
            <div className="inline-block h-7 w-20 animate-pulse rounded-xs bg-grey-750"></div>
          </div>
        </div>
        <div className="flex w-full items-center justify-between gap-2 text-right font-light text-body-secondary text-xs">
          <div>
            <div className="inline-block h-6 w-40 animate-pulse rounded-xs bg-grey-800"></div>
          </div>
          <div className="grow text-right">
            <div className="inline-block h-6 w-36 animate-pulse rounded-xs bg-grey-800"></div>
          </div>
        </div>
      </div>
    </div>
  )
}

const ValidatorRow: FC<{
  option: BondOptionType
  tokenId: TokenId
  isSelected?: boolean
  isLoading?: boolean
  showOwner?: boolean
  onClick: () => void
}> = ({ option, isSelected, isLoading, showOwner, tokenId, onClick }) => {
  const token = useToken(tokenId)
  const { t } = useTranslation()

  return (
    <button
      type="button"
      key={option.hotkey}
      onClick={onClick}
      className={cn(
        "flex h-14.5 w-full shrink-0 items-center gap-6 overflow-hidden px-12 pl-8 text-left hover:bg-grey-750 focus:bg-grey-700",
        "disabled:cursor-not-allowed disabled:opacity-50",
        isSelected && "bg-grey-800 text-body-secondary"
      )}
    >
      <AccountIcon address={option.hotkey} className="size-16 shrink-0 text-xl" />
      <div className="flex h-full grow flex-col justify-center gap-2 overflow-hidden">
        <div className="flex w-full justify-between gap-8 text-body text-sm">
          <div className={"min-w-0"}>
            <div className="flex items-center gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="flex min-w-0">
                    <ValidatorLabel text={option.label} />
                  </div>
                </TooltipTrigger>
                <TooltipContent>
                  <Address address={option.hotkey} noShorten noTooltip />
                </TooltipContent>
              </Tooltip>
            </div>
          </div>
          {option.dailyYield !== undefined && (
            <div
              className="flex shrink-0 items-center gap-1 text-alert-success tabular-nums"
              data-testid="daily-yield"
            >
              {formatDailyYield(option.dailyYield)}
              {/* uncapped, explained where it is high (Lee, Dec 15; same words on siltapp) */}
              {isHighYield(option.dailyYield) && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span data-testid="high-yield-note" className="text-body-secondary">
                      <InfoIcon className="size-6" />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-[min(92vw,30rem)]">
                    {t(HIGH_YIELD_NOTE)}
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
          )}
        </div>
        <div
          className={cn(
            "flex w-full justify-between text-body-secondary text-xs",
            isLoading && "animate-pulse"
          )}
        >
          <div className="flex items-center gap-4">
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-2">
                  <LockIcon />
                  {/* an aggregate: shortened as siltapp, the exact amount in the tooltip */}
                  <span>
                    {compact(BigInt(option.totalStaked.toString()))} {token?.symbol}
                  </span>
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <div className="flex flex-col gap-2">
                  <div>{t("Total staked in this validator:")}</div>
                  <TokensAndFiat
                    tokenId={tokenId}
                    planck={option.totalStaked}
                    noFiat
                    noCountUp
                    noTooltip
                  />
                </div>
              </TooltipContent>
            </Tooltip>
            {showOwner && option.isSubnetOwner && (
              <>
                <div className="inline-block size-2 rounded-full bg-body-disabled" />
                <div>{t("Subnet owner")}</div>
              </>
            )}
          </div>
        </div>
      </div>
    </button>
  )
}
