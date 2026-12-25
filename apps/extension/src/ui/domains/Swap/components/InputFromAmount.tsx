import { BalanceFormatter } from "@talismn/balances"
import { AlertCircleIcon } from "@talismn/icons"
import { Fiat } from "@ui/domains/Asset/Fiat"
import { amountTextProblem } from "@ui/silt/amountText"
import { formatAmount, parseAmount } from "@ui/silt/chain/units"
import { FaucetLink } from "@ui/silt/faucet"
import { isSilt } from "@ui/silt/tokens"
import { useToken } from "@ui/state/chaindata"
import { useTokenRates } from "@ui/state/tokenRates"
import { useCallback, useEffect, useMemo, useRef } from "react"
import { useTranslation } from "react-i18next"
import { useSwap } from "../SwapProvider"

const toText = (amount: bigint | null) =>
  amount === null ? "" : formatAmount(amount, 9).replace(/,/g, "")

/** undefined: nothing typed; null: not an amount */
const parseText = (value: string): bigint | null | undefined => {
  if (!value) return undefined
  try {
    return parseAmount(value)
  } catch {
    return null
  }
}

/** What is typed, the amount it stands for and what is wrong with it. */
export const useAmountInput = () => {
  const { t } = useTranslation()
  const {
    fromTokenId,
    fromAmount,
    setFromAmount,
    fromText: value,
    setFromText: setValue,
    check,
    rules,
    side,
    symbol,
  } = useSwap()
  const fromToken = useToken(fromTokenId ?? undefined)

  // one text for the field and its message, wherever each is shown (BH-2)
  const refValue = useRef(value)
  refValue.current = value

  // The order follows what is typed at once: nothing is ever reviewed for an earlier amount.
  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      // kept as typed, even when it isn't an amount: the message below says why (BH-2)
      const nextValue = e.target.value
      setValue(nextValue)
      setFromAmount(parseText(nextValue) ?? null)
    },
    [setFromAmount, setValue]
  )

  // Keep input text in sync when amount is changed externally (e.g. Max/reverse).
  useEffect(() => {
    // If the current input already parses to the same amount, don't overwrite.
    // This prevents reformatting while the user is typing (e.g. "0.00" → "0").
    if ((parseText(refValue.current) ?? null) === fromAmount) return
    setValue(toText(fromAmount))
  }, [fromAmount, setValue])

  const errorMessage = useMemo(() => {
    const problem = amountTextProblem(value, fromToken?.decimals ?? 9)
    if (problem) return t(problem.message, problem.values)
    if (parseText(value) === null) return t("Enter an amount such as 1.5")
    if (check.tooMuch) return t("More than you have")
    if (check.tooSmall && rules)
      return t("The smallest order is {{amount}} {{unit}}", {
        amount: formatAmount(rules.minOffer),
        unit: side === "Buy" ? "SILT" : symbol,
      })
    if (check.fillsTooLittle && rules)
      return t("Too little of this can trade now: the smallest order is {{amount}} {{unit}}", {
        amount: formatAmount(rules.minOffer),
        unit: side === "Buy" ? "SILT" : symbol,
      })
    return undefined
  }, [
    value,
    fromToken?.decimals,
    check.tooMuch,
    check.tooSmall,
    check.fillsTooLittle,
    rules,
    side,
    symbol,
    t,
  ])

  return { value, onChange: handleChange, errorMessage }
}

export const InputFromAmount = () => {
  const { t } = useTranslation()
  const { fromTokenId, fromAmount, fromAddress, check, side } = useSwap()
  const { value, onChange, errorMessage } = useAmountInput()
  // paying more SILT than the account has: on the testnet, the faucet (4.4.3)
  const isShort = side === "Buy" && !!check.tooMuch
  const fromToken = useToken(fromTokenId ?? undefined)
  const tokenRates = useTokenRates(fromTokenId)

  const formatter = useMemo(
    () => new BalanceFormatter(fromAmount ?? 0n, fromToken?.decimals ?? 9, tokenRates),
    [fromAmount, fromToken, tokenRates]
  )

  return (
    <div className="flex w-full flex-col overflow-hidden text-right">
      <input
        type="text"
        inputMode="decimal"
        id="swap-amount-input"
        autoComplete="off"
        aria-label={t("Amount to swap")}
        disabled={!fromToken}
        className="w-full bg-transparent text-right text-md text-white placeholder-body-secondary"
        value={value}
        placeholder="0"
        onChange={onChange}
      />
      {errorMessage ? (
        <div
          role="alert"
          className="flex w-full items-center justify-end gap-2 overflow-hidden text-alert-error text-xs"
        >
          <AlertCircleIcon className="size-6 shrink-0" />
          {errorMessage}
          {isShort && <FaucetLink address={fromAddress ?? undefined} className="ml-2 text-xs" />}
        </div>
      ) : isSilt(fromTokenId) ? null : (
        <div className="flex items-center justify-end gap-2">
          <p className="truncate text-body-inactive text-xs leading-none">
            <Fiat isEstimate amount={formatter} noCountUp />
          </p>
        </div>
      )}
    </div>
  )
}
