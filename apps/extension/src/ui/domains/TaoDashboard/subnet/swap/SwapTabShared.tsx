import type { SubDTaoToken, TokenId } from "@talismn/chaindata-provider"
import { Button } from "@ui/components/Button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { TokensAndFiat } from "@ui/domains/Asset/TokensAndFiat"
import { useAmountInput } from "@ui/domains/Swap/components/InputFromAmount"
import { SwapMarketProblems } from "@ui/domains/Swap/components/SwapForm"
import { SwapOrderWarnings, SwapPriceCheck } from "@ui/domains/Swap/components/SwapOrderDetails"
import { SwapWarning } from "@ui/domains/Swap/components/SwapWarning"
import type { SwapInit } from "@ui/domains/Swap/hooks/useSwapModal"
import { SwapProvider, useSwap } from "@ui/domains/Swap/SwapProvider"
import { percent } from "@ui/domains/Swap/swap-order"
import type { Estimate } from "@ui/silt/chain/estimate"
import { alphaUnit, rateText, showAmount } from "@ui/silt/chain/units"
import { useToken } from "@ui/state/chaindata"
import { cn } from "@ui/util/cn"
import { formatFee } from "@ui/util/formatBalance"
import {
  type FC,
  type PropsWithChildren,
  type ReactNode,
  useCallback,
  useMemo,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import { SwapConfirmModal } from "./SwapConfirmModal"

/** Below a subnet token's ticker: its number. Without a ticker that is the number, so the name. */
export const subnetLine = ({ netuid, symbol, subnetName }: SubDTaoToken) =>
  symbol === alphaUnit(netuid) ? (subnetName ?? `Subnet ${netuid}`) : `SN${netuid}`

type SwapInputsContainerProps = PropsWithChildren<{
  label: ReactNode
  right?: ReactNode
}>

export const SwapInputsContainer: FC<SwapInputsContainerProps> = ({ label, right, children }) => (
  <div className="flex w-full flex-col gap-5 overflow-hidden">
    <div className="flex min-h-10 items-center justify-between gap-4 pr-6 pl-2 text-body-secondary text-sm">
      <div className="shrink-0">{label}</div>
      {right}
    </div>
    <div className="w-full overflow-hidden">{children}</div>
  </div>
)

type SwapDetailsRowProps = PropsWithChildren<{
  label: ReactNode
  valueClassName?: string
}>

export const SwapDetailsRow: FC<SwapDetailsRowProps> = ({ label, valueClassName, children }) => (
  <div className="flex h-14 w-full items-center justify-between text-sm">
    <div className="text-body-secondary">{label}</div>
    <div className={valueClassName}>{children}</div>
  </div>
)

type SwapPriceImpactProps = {
  priceImpact: number | null | undefined
  isLoading?: boolean
}

export const SwapPriceImpact: FC<SwapPriceImpactProps> = ({ priceImpact, isLoading }) => {
  const { t } = useTranslation()

  if (typeof priceImpact === "number") {
    return (
      <div
        className={cn(
          isLoading && "animate-pulse",
          priceImpact > 0.5 && "text-alert-warn",
          priceImpact > 2 && "text-alert-error"
        )}
      >
        {percent(priceImpact / 100) === percent(0) ? t("none") : percent(priceImpact / 100)}
      </div>
    )
  }

  if (isLoading)
    return <div className="animate-pulse rounded-xs bg-body-disabled text-body-disabled">0.00%</div>

  return "–"
}

/** The whole panel around Swap's own order logic: the same provider, rules, review and result. */
export const SwapPanel: FC<
  PropsWithChildren<{ stateInit: SwapInit; label: string; id: string }>
> = ({ stateInit, label, id, children }) => {
  // A finished order starts the form over, with the account that was used.
  const [round, setRound] = useState<{ key: number; fromAddress?: string }>({ key: 0 })
  const init = useMemo(
    () => ({ ...stateInit, fromAddress: round.fromAddress }),
    [stateInit, round.fromAddress]
  )
  const handleDone = useCallback(
    (fromAddress: string | undefined) => setRound((r) => ({ key: r.key + 1, fromAddress })),
    []
  )

  return (
    <SwapProvider key={round.key} stateInit={init}>
      <div id={id} className="flex size-full flex-col overflow-hidden">
        {children}
      </div>
      <SwapConfirmModal title={label} onDone={handleDone} />
    </SwapProvider>
  )
}

/** Warnings, the order's figures and the button. */
export const SwapPanelFooter: FC<{ label: string; color: "buy" | "sell" }> = ({ label, color }) => {
  const { t } = useTranslation()
  const { symbol, check, last, fee, fromAddress, reviewTrade, isReading, reviewProblem } = useSwap()
  const { now } = check

  return (
    <div className="flex w-full shrink-0 flex-col gap-5 overflow-hidden border-black-tertiary border-t bg-grey-850 p-10 pt-5">
      <div className="flex w-full flex-col overflow-hidden">
        <SwapDetailsRow label={t("Network fee")}>
          {fee ? t("up to {{amount}} SILT", { amount: formatFee(fee) }) : "–"}
        </SwapDetailsRow>
        <SwapDetailsRow label={now ? t("Average price") : t("Last trade")}>
          {now?.gets
            ? rateText(symbol, averagePrice(now, color === "buy"))
            : last.data
              ? rateText(symbol, last.data)
              : "–"}
        </SwapDetailsRow>
        <SwapDetailsRow label={t("Price impact")}>
          <SwapPriceImpact priceImpact={now ? now.impact * 100 : undefined} />
        </SwapDetailsRow>
      </div>
      <SwapPriceCheck />
      {!!reviewProblem && <SwapWarning>{reviewProblem}</SwapWarning>}
      <Button
        fullWidth
        color={color}
        onClick={reviewTrade}
        disabled={!check.canReview || !fromAddress}
        processing={isReading}
        className="h-24 w-full rounded border-none text-black"
      >
        {label}
      </Button>
    </div>
  )
}

const averagePrice = ({ used, gets }: Estimate, isBuy: boolean) =>
  isBuy ? { n: Number(used), d: Number(gets) } : { n: Number(gets), d: Number(used) }

/** Why this can't be traded or what to know first, in the words of Swap. */
export const SwapPanelWarnings: FC = () => (
  <>
    <SwapMarketProblems />
    <SwapOrderWarnings />
  </>
)

export const SwapAmountInput: FC<{ disabled?: boolean; className?: string }> = ({
  disabled,
  className,
}) => {
  const { t } = useTranslation()
  const { value, onChange } = useAmountInput()

  return (
    <input
      type="text"
      inputMode="decimal"
      placeholder={t("Enter amount")}
      value={value}
      disabled={disabled}
      data-testid="panel-amount"
      className={cn(
        "peer inline-block grow text-ellipsis bg-transparent text-body text-sm placeholder:text-body-disabled",
        className
      )}
      onChange={onChange}
    />
  )
}

/** Talisman keeps the line's height, so the panel doesn't move when a message comes. */
export const SwapAmountError: FC = () => {
  const { errorMessage } = useAmountInput()
  if (!errorMessage) return null

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="line-clamp-1 w-full pt-2 text-alert-error text-xs">{errorMessage}</div>
      </TooltipTrigger>
      <TooltipContent>{errorMessage}</TooltipContent>
    </Tooltip>
  )
}

/** An amount the account has. Undefined: not read, which isn't 0. */
export const SwapBalance: FC<{ amount: bigint | undefined; tokenId: TokenId | null }> = ({
  amount,
  tokenId,
}) => {
  const { t } = useTranslation()

  return (
    <div className="text-body-secondary text-sm">
      {t("Balance:")}{" "}
      {amount === undefined ? (
        "–"
      ) : (
        <TokensAndFiat planck={amount} tokenId={tokenId ?? undefined} noCountUp noFiat />
      )}
    </div>
  )
}

export const SwapMaxButton: FC = () => {
  const { t } = useTranslation()
  const { available, onMaxFromAmountClick } = useSwap()
  if (available === undefined) return null

  return (
    <button
      type="button"
      disabled={!available}
      className="rounded-full bg-grey-800 px-3 py-1.5 text-body-secondary text-sm enabled:hover:bg-grey-700 disabled:text-body-disabled"
      onClick={onMaxFromAmountClick}
    >
      {t("Max")}
    </button>
  )
}

/** What the order gets now, from the order book. */
export const SwapOutputEstimate: FC = () => {
  const { toTokenId, toAmount, fromAmount, book } = useSwap()
  const token = useToken(toTokenId ?? undefined)
  const isLoading = !!fromAmount && book.isLoading

  return (
    <span
      className={cn(
        "text-body-disabled",
        isLoading && "animate-pulse rounded-xs bg-body-disabled",
        !!toAmount && !isLoading && "text-white"
      )}
    >
      {showAmount(toAmount ?? 0n)} {token?.symbol}
    </span>
  )
}
