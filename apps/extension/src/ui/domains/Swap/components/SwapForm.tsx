import { LoaderIcon } from "@talismn/icons"
import { Button } from "@ui/components/Button"
import { RowScroll } from "@ui/components/RowScroll"
import { Tabs } from "@ui/components/Tabs"
import { WizardModalDialog } from "@ui/components/WizardModalDialog"
import { ConnectionMessage } from "@ui/silt/ConnectionMessage"
import { useSiltConnection } from "@ui/state/bittensor"
import { useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useSwapModal } from "../hooks/useSwapModal"
import { whyNoReview } from "../limit-price"
import { useSwap } from "../SwapProvider"
import { AvailableBalance } from "./AvailableBalance"
import { InputFromAmount } from "./InputFromAmount"
import { ReverseButton } from "./ReverseButton"
import { SelectTokenButton } from "./SelectTokenButton"
import { SwapAccountPicker } from "./SwapAccountPicker"
import { SwapMarketButton } from "./SwapMarketButton"
import { SwapOrderDetails, SwapPriceCheck } from "./SwapOrderDetails"
import { SwapWarning } from "./SwapWarning"
import { ToAmountDisplay } from "./ToAmountDisplay"
import { TokenAndAmountContainer } from "./TokenAndAmountContainer"

export const SwapForm = () => {
  const { t } = useTranslation()
  const { close } = useSwapModal()

  const {
    toBalance,
    available,
    fromAddress,
    fromTokenId,
    setFromTokenId,
    onMaxFromAmountClick,
    toTokenId,
    setToTokenId,
    fromAssetIds,
    toAssetIds,
    setFromAddress,
    isLimit,
    setIsLimit,
    check,
    reviewTrade,
    isReading,
    reviewProblem,
  } = useSwap()
  const noReview = useNoReviewText()

  const focusAmountInput = useCallback(() => {
    // Defer to let the token picker modal close and the input re-enable
    setTimeout(() => {
      const el = document.getElementById("swap-amount-input")
      if (el instanceof HTMLInputElement && !el.disabled) el.focus()
    }, 100)
  }, [])

  const handleChangeToToken = useCallback(
    (tokenId: string | null) => {
      setToTokenId(tokenId)
      focusAmountInput()
    },
    [setToTokenId, focusAmountInput]
  )

  const handleChangeFromToken = useCallback(
    (tokenId: string | null) => {
      setFromTokenId(tokenId)
      focusAmountInput()
    },
    [setFromTokenId, focusAmountInput]
  )

  const tabs = useMemo(
    () => [
      { value: "now", label: t("Now, best price") },
      { value: "limit", label: t("At my price") },
    ],
    [t]
  )

  return (
    <WizardModalDialog
      className="h-auto min-h-0 w-full grow border-none"
      title={t("Swap")}
      onCloseClick={close}
      contentClassName="relative flex min-h-0 flex-col overflow-hidden! p-0!"
    >
      <RowScroll>
        <div className="flex w-full flex-col gap-8 px-12">
          <Tabs
            tabs={tabs}
            selected={isLimit ? "limit" : "now"}
            onChange={(v) => setIsLimit(v === "limit")}
          />
          <div className="relative flex shrink-0 flex-col gap-6">
            <TokenAndAmountContainer
              tokenButton={
                <SelectTokenButton
                  onSelectTokenId={handleChangeFromToken}
                  selectedTokenId={fromTokenId}
                  allowedTokenIds={fromAssetIds}
                />
              }
              tokenAmount={<InputFromAmount />}
              accountButton={
                <SwapAccountPicker
                  title={t("Account")}
                  subtitle={t("From")}
                  allowZeroBalance
                  tokenId={fromTokenId}
                  value={fromAddress}
                  onAccountChange={setFromAddress}
                />
              }
              accountBalance={
                <AvailableBalance
                  label={t("Available:")}
                  balance={available}
                  tokenId={fromTokenId}
                  onMaxClick={onMaxFromAmountClick}
                />
              }
              isError={check.tooMuch}
            />

            <TokenAndAmountContainer
              tokenButton={
                <SelectTokenButton
                  onSelectTokenId={handleChangeToToken}
                  selectedTokenId={toTokenId}
                  allowedTokenIds={toAssetIds}
                />
              }
              tokenAmount={<ToAmountDisplay />}
              accountButton={
                // an order pays back into the account that placed it
                <SwapAccountPicker
                  title={t("Account")}
                  subtitle={t("To")}
                  tokenId={toTokenId}
                  value={fromAddress}
                />
              }
              accountBalance={<AvailableBalance balance={toBalance} tokenId={toTokenId} />}
              isError={false}
            />

            <ReverseButton className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
          </div>

          <SwapMarketProblems />

          <SwapOrderDetails />
          <SwapMarketButton />
        </div>
      </RowScroll>
      <div className="mt-auto flex w-full shrink-0 flex-col gap-8 bg-black px-12 pt-8 pb-12">
        <SwapPriceCheck />
        {!!reviewProblem && <SwapWarning>{reviewProblem}</SwapWarning>}
        <Button
          fullWidth
          primary
          disabled={!check.canReview || !fromAddress}
          processing={isReading}
          onClick={reviewTrade}
        >
          {t("Review")}
        </Button>
        {!!noReview && !isReading && (
          <div className="text-center text-body-secondary text-xs" data-testid="review-off-reason">
            {noReview}
          </div>
        )}
      </div>
    </WizardModalDialog>
  )
}

/** Why Review is off, in a few words under it (4.4.3, Lee: never grey without a reason). */
const useNoReviewText = () => {
  const { t } = useTranslation()
  const {
    fromAddress,
    fromTokenId,
    toTokenId,
    fromAmount,
    isLimit,
    limit,
    anyPrice,
    readError,
    check,
    symbol,
    side,
  } = useSwap()
  const why = whyNoReview({
    fromAddress,
    pair: !!fromTokenId && !!toTokenId,
    amount: fromAmount,
    isLimit,
    limit,
    anyPrice,
    unreadable: !!readError,
    check,
  })
  if (!why) return undefined
  return {
    account: t("Choose an account"),
    token: t("Choose a token to swap to"),
    amount: t("Enter an amount"),
    price: t("Enter your price"),
    badPrice: t("Enter a price above 0, such as 0.25"),
    tooMuch: t("You don't have that much"),
    tooSmall: t("The amount is below the smallest order"),
    unreadable: t("The market can't be read right now"),
    nothingNow:
      side === "Buy"
        ? t("Nobody is selling {{symbol}} right now", { symbol })
        : t("Nobody is buying {{symbol}} right now", { symbol }),
    confirmPrice: t("Tick the box above to use this price"),
    reading: t("Reading the market…"),
  }[why]
}

/** Why there is nothing to trade, or nothing to judge an order by. */
export const SwapMarketProblems = () => {
  const { t } = useTranslation()
  const { marketsError, hasNoMarkets, readError } = useSwap()
  const connection = useSiltConnection()

  return (
    <>
      {/* nothing to trade until the chain answers: say so (UX 14, Lee 4.4) */}
      {connection.status !== "success" && (
        <ConnectionMessage className="text-center text-body-secondary text-sm" />
      )}
      {!!marketsError && (
        <SwapWarning>{t("Can't read the markets: {{error}}", { error: marketsError })}</SwapWarning>
      )}
      {hasNoMarkets && (
        <SwapWarning>
          {t("No markets yet. Each subnet gets a market once it is registered.")}
        </SwapWarning>
      )}
      {!!readError && (
        <SwapWarning>
          {t("Can't read the market right now: {{error}}", { error: readError.message })}
        </SwapWarning>
      )}
    </>
  )
}

export const SwapFormShimmer = () => {
  const { t } = useTranslation()
  const { close } = useSwapModal()

  return (
    <WizardModalDialog
      className="h-auto min-h-[min(37.5rem,calc(100dvh-2rem))] w-full grow border-none"
      title={t("Swap")}
      onCloseClick={close}
    >
      <div className="flex flex-col items-center gap-2 pt-64 text-body-secondary leading-[140%]">
        <LoaderIcon className="h-16 w-16 animate-spin-slow" />
        <div className="mt-4 font-bold text-base text-white opacity-70">
          {t("Loading the markets…")}
        </div>
        <div className="font-normal text-sm opacity-70">{t("This shouldn't take long...")}</div>
      </div>
    </WizardModalDialog>
  )
}
