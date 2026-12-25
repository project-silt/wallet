import { Checkbox } from "@ui/components/Checkbox"
import { Dropdown } from "@ui/components/Dropdown"
import { TokensAndFiat } from "@ui/domains/Asset/TokensAndFiat"
import { ValidatorLabel } from "@ui/domains/Staking/shared/ValidatorLabel"
import { AMOUNT_HELP, amountTextProblem } from "@ui/silt/amountText"
import { MAX_SLIP_PERCENT } from "@ui/silt/chain/estimate"
import { showAmount } from "@ui/silt/chain/units"
import { useHotkeys, useValidatorLabels } from "@ui/silt/hooks"
import { formatFee } from "@ui/util/formatBalance"
import { type FC, type ReactNode, useEffect, useMemo, useRef } from "react"
import { useTranslation } from "react-i18next"
import { emptyMarket, priceChips } from "../limit-price"
import { useSwap } from "../SwapProvider"
import { percent } from "../swap-order"
import { OwnOrdersWarning } from "./OwnOrdersWarning"
import { QuoteExchangeRate } from "./QuoteExchangeRate"
import { SwapRow } from "./SwapRow"
import { SwapWarning } from "./SwapWarning"

/** The price of the order, where alpha comes from or goes to, and the 5% rule. */
export const SwapOrderDetails = () => {
  const { t } = useTranslation()
  const {
    fromTokenId,
    toTokenId,
    netuid,
    side,
    isLimit,
    limit,
    limitText,
    toAmount,
    deposit,
    check,
    versus,
    fee,
  } = useSwap()
  const { now, far } = check

  if (!fromTokenId || !toTokenId || netuid === undefined) return null

  return (
    <>
      <div
        className="flex w-full shrink-0 flex-col rounded bg-grey-900 px-8 py-4"
        data-testid="estimate"
      >
        {isLimit ? (
          <>
            <LimitPriceField />
            {limit === null && (
              <div role="alert" className="text-right text-alert-error text-xs">
                {/* a comma or a space says so, as in every amount field (BH-2) */}
                {amountTextProblem(limitText)
                  ? t(AMOUNT_HELP)
                  : t("Enter a price above 0, such as 0.25")}
              </div>
            )}
            <SwapRow label={t("If it all fills, you get at least")}>
              {toAmount === null ? (
                "–"
              ) : (
                <TokensAndFiat planck={toAmount} tokenId={toTokenId} noFiat noCountUp />
              )}
            </SwapRow>
            <SwapRow label={t("Refundable deposit")}>{showAmount(deposit, "up")} SILT</SwapRow>
          </>
        ) : (
          <>
            <SwapRow label={t("Price impact")}>
              <span
                className={
                  now && now.impact > MAX_SLIP_PERCENT / 100 ? "text-alert-warn" : undefined
                }
              >
                {!now ? "–" : percent(now.impact) === percent(0) ? t("none") : percent(now.impact)}
              </span>
            </SwapRow>
            <SwapRow label={t("Against the last trade")}>
              <span className={far ? "text-alert-warn" : undefined}>{now ? versus : "–"}</span>
            </SwapRow>
            <QuoteExchangeRate />
          </>
        )}
        <SwapRow label={t("Network fee")}>
          {fee ? t("up to {{amount}} SILT", { amount: formatFee(fee) }) : "–"}
        </SwapRow>
        {side === "Sell" ? <SellFrom /> : <BoughtAlphaGoesTo />}
      </div>
      <SwapOrderWarnings />
    </>
  )
}

/**
 * The price of an order at the user's price (4.4.3, Lee): a field that looks like one, with its own
 * label, focused when the tab opens, and the book's prices one tap away. No price is filled in.
 */
const LimitPriceField = () => {
  const { t } = useTranslation()
  const { symbol, side, limitText, setLimitText, book, last } = useSwap()
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
  }, [])
  const chips = priceChips(book.data, last.data)
  const label = t("Your price per {{symbol}}", { symbol })
  const chipLabel = {
    bid: t("Highest buy offer"),
    ask: t("Lowest sell offer"),
    last: t("Last trade"),
  }

  return (
    <div className="flex flex-col gap-3 py-2" data-testid="limit-price">
      <label htmlFor="swap-limit-input" className="text-body-secondary text-xs">
        {label}
      </label>
      <div className="flex items-center gap-2 rounded border border-grey-700 bg-black-primary px-6 py-4 focus-within:border-body-secondary">
        <input
          ref={input}
          type="text"
          inputMode="decimal"
          id="swap-limit-input"
          autoComplete="off"
          className="w-full min-w-0 bg-transparent text-left text-sm text-white"
          value={limitText}
          onChange={(e) => setLimitText(e.target.value)}
        />
        <span className="shrink-0 text-body-secondary text-sm">SILT</span>
      </div>
      <div className="text-body-secondary text-xs leading-paragraph">
        {side === "Buy"
          ? t("The most you pay for 1 {{symbol}}.", { symbol })
          : t("The least you take for 1 {{symbol}}.", { symbol })}
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-3" data-testid="limit-price-chips">
          {chips.map((c) => (
            <button
              key={c.kind}
              type="button"
              className="rounded-full border border-grey-700 px-4 py-1 text-body-secondary text-xs hover:border-body-secondary hover:text-white"
              onClick={() => {
                setLimitText(c.text)
                input.current?.focus()
              }}
            >
              {chipLabel[c.kind]} {c.text}
            </button>
          ))}
        </div>
      )}
      {emptyMarket(book.data, last.data) && (
        <div className="text-body-secondary text-xs leading-paragraph">
          {t(
            "No trades yet. Set any price; your order waits in the book until someone matches it."
          )}
        </div>
      )}
    </div>
  )
}

/** What the user has to know about this order. */
export const SwapOrderWarnings = () => {
  const { warnings, ownOrders } = useSwap()

  return (
    <>
      {warnings.map((w) => (
        <SwapWarning key={w}>{w}</SwapWarning>
      ))}
      <OwnOrdersWarning orders={ownOrders} />
    </>
  )
}

/**
 * A price far from the last trade, and the box to go past the 5% cap. It stands by the button and
 * never scrolls away, because the button can be off until the box is ticked (audit W-03).
 */
export const SwapPriceCheck = () => {
  const { t } = useTranslation()
  const { check, priceWarning, anyPrice, setAnyPrice } = useSwap()
  const { whole, far, capped, askAnyPrice, outlook } = check

  return (
    <>
      {!!priceWarning && <SwapWarning>{priceWarning}</SwapWarning>}
      {askAnyPrice && (whole || outlook) && (
        <Checkbox
          className="shrink-0 px-4 text-body-secondary text-xs"
          checked={anyPrice}
          onChange={(e) => setAnyPrice(e.target.checked)}
        >
          {!whole
            ? t("Use this price anyway.")
            : far && !capped && !anyPrice
              ? t("Trade at this price anyway.")
              : t(
                  "Fill more at any price. On average that is {{percent}} worse than the best price.",
                  { percent: percent(whole.impact) }
                )}
        </Checkbox>
      )}
    </>
  )
}

type Choice = { value: string; label: ReactNode }

const ChoiceRow: FC<{
  label: ReactNode
  hint?: ReactNode
  items: Choice[]
  value: string
  onChange: (value: string) => void
}> = ({ label, hint, items, value, onChange }) => (
  <div className="flex flex-col gap-3 py-2 text-body-secondary text-xs">
    <div className="flex items-center justify-between gap-8" data-together>
      <div className="shrink-0">{label}</div>
      <Dropdown
        className="min-w-0 max-w-[70%] grow"
        buttonClassName="px-6 py-3 gap-4"
        optionClassName="px-6 py-3"
        items={items}
        propertyKey="value"
        propertyLabel="label"
        value={items.find((i) => i.value === value) ?? items[0]}
        onChange={(item) => item && onChange(item.value)}
      />
    </div>
    {hint && <div className="leading-paragraph">{hint}</div>}
  </div>
)

const SellFrom = () => {
  const { t } = useTranslation()
  const { position, symbol, fromHotkey, setFromHotkey } = useSwap()
  const staked = useMemo(() => position?.staked ?? [], [position])
  const label = useValidatorLabels(
    staked.map((s) => s.hotkey),
    "hotkey"
  )

  if (!staked.length) return null

  return (
    <ChoiceRow
      label={t("Sell from")}
      value={fromHotkey}
      onChange={setFromHotkey}
      items={[
        {
          value: "",
          label: t("Unstaked {{symbol}} · {{amount}}", {
            symbol,
            amount: showAmount(position?.free ?? 0n),
          }),
        },
        ...staked.map((s) => ({
          value: s.hotkey,
          label: <ValidatorLabel text={label(s.hotkey)} after={` · ${showAmount(s.amount)}`} />,
        })),
      ]}
    />
  )
}

/** What happens to bought alpha, by whether a validator was chosen. */
export const useStakeToHint = () => {
  const { t } = useTranslation()
  const { stakeTo } = useSwap()
  return stakeTo
    ? t("It starts earning with this validator. You can unstake it at any time.")
    : t("If you set an auto-stake validator, they go there instead.")
}

const BoughtAlphaGoesTo = () => {
  const { t } = useTranslation()
  const { netuid, stakeTo, setStakeTo } = useSwap()
  const hint = useStakeToHint()
  const { data: hotkeys } = useHotkeys(netuid)
  const label = useValidatorLabels(
    (hotkeys ?? []).map((h) => h.hotkey),
    "hotkey"
  )

  if (!hotkeys?.length) return null

  return (
    <ChoiceRow
      label={t("Bought tokens go to")}
      value={stakeTo}
      onChange={setStakeTo}
      hint={hint}
      items={[
        { value: "", label: t("My unstaked balance") },
        ...hotkeys.map((h) => ({
          value: h.hotkey,
          label: <ValidatorLabel text={label(h.hotkey)} />,
        })),
      ]}
    />
  )
}
