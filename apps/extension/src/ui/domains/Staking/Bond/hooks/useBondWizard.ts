import type { Address } from "@core/types/base"
import { bind } from "@react-rxjs/core"
import { BalanceFormatter } from "@talismn/balances"
import type { TokenId } from "@talismn/chaindata-provider"
import { useAccountByAddress } from "@ui/state/accounts"
import { useToken } from "@ui/state/chaindata"
import { useTokenRates } from "@ui/state/tokenRates"
import { type SetStateAction, useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { BehaviorSubject } from "rxjs"

import { useFeeToken } from "../../../SendFunds/useFeeToken"
import { useGetStakeInfo } from "../../shared/useGetStakeInfo"

/** "rewards": changes where the rewards go (the choice on the form), whatever amount is typed */
type WizardStep = "form" | "review" | "rewards"

type WizardState = {
  step: WizardStep
  address: Address | null
  tokenId: TokenId | null
  plancks: bigint | null
  displayMode: "token" | "fiat"
  isAccountPickerOpen: boolean
  isValidatorPickerOpen: boolean
  /** who to stake with, for an account that isn't staking yet */
  validator: Address | null
  /** where rewards go, as chosen on the form; null: not chosen (a first stake: to the stake) */
  payee: "Staked" | "Stash" | null
}

const DEFAULT_STATE: WizardState = {
  step: "form",
  address: null,
  tokenId: null,
  plancks: null,
  displayMode: "token",
  isAccountPickerOpen: false,
  isValidatorPickerOpen: false,
  validator: null,
  payee: null,
}

const wizardState$ = new BehaviorSubject(DEFAULT_STATE)

const setWizardState = (state: SetStateAction<WizardState>) => {
  if (typeof state === "function") wizardState$.next(state(wizardState$.value))
  else wizardState$.next(state)
}

const [useWizardState] = bind(wizardState$)

const useInnerOpenClose = (key: "isAccountPickerOpen" | "isValidatorPickerOpen") => {
  const state = useWizardState()
  const isOpen = state[key]

  const setIsOpen = useCallback(
    (value: boolean) => setWizardState((prev) => ({ ...prev, [key]: value })),
    [key]
  )

  const open = useCallback(() => setIsOpen(true), [setIsOpen])
  const close = useCallback(() => setIsOpen(false), [setIsOpen])

  const toggle = useCallback(
    () => setWizardState((prev) => ({ ...prev, [key]: !prev[key] })),
    [key]
  )

  return { isOpen, setIsOpen, open, close, toggle }
}

export const useResetBondWizard = () => {
  const reset = useCallback(
    (init: Pick<WizardState, "address" | "tokenId" | "step">) =>
      setWizardState({ ...DEFAULT_STATE, ...init }),
    []
  )

  return reset
}

export const useBondWizard = () => {
  const { t } = useTranslation()

  const { step, displayMode, validator, tokenId, address, plancks, payee } = useWizardState()

  const account = useAccountByAddress(address)
  const token = useToken(tokenId)
  const feeToken = useFeeToken(token?.id)
  const tokenRates = useTokenRates(tokenId)
  const accountPicker = useInnerOpenClose("isAccountPickerOpen")
  const validatorPicker = useInnerOpenClose("isValidatorPickerOpen")

  const {
    payload,
    targets,
    isStaking,
    round,
    minBond,
    staked,
    maxPlancks,
    feeEstimate,
    isLoading,
    error,
  } = useGetStakeInfo({ address, plancks, validator, payee: payee ?? "Staked" })

  // TODO rename to amountToStake
  const formatter = useMemo(
    () =>
      typeof plancks === "bigint"
        ? new BalanceFormatter(plancks, token?.decimals, tokenRates)
        : null,
    [plancks, token?.decimals, tokenRates]
  )

  const setAddress = useCallback(
    (address: Address) => setWizardState((prev) => ({ ...prev, address })),
    []
  )

  const setTokenId = useCallback(
    (tokenId: TokenId) => setWizardState((prev) => ({ ...prev, tokenId })),
    []
  )

  const setPlancks = useCallback(
    (plancks: bigint | null) => setWizardState((prev) => ({ ...prev, plancks })),
    []
  )

  const toggleDisplayMode = useCallback(() => {
    setWizardState((prev) => ({
      ...prev,
      displayMode: prev.displayMode === "token" ? "fiat" : "token",
    }))
  }, [])

  const isFormValid = !!account && !!token && !!formatter && !!plancks && plancks > 0n

  const setStep = useCallback(
    (step: WizardStep) => {
      setWizardState((prev) => {
        if (prev.step === "form" && step === "review" && !isFormValid) return prev

        return { ...prev, step }
      })
    },
    [isFormValid]
  )

  const setValidator = useCallback(
    (validator: Address | null) => setWizardState((prev) => ({ ...prev, validator })),
    []
  )

  const setPayee = useCallback(
    (payee: "Staked" | "Stash" | null) => setWizardState((prev) => ({ ...prev, payee })),
    []
  )

  const inputErrorMessage = useMemo(() => {
    if (error) return error.message

    if (account?.type === "watch-only") return t("Cannot stake from a watched account")

    if (!formatter || typeof minBond !== "bigint" || typeof staked !== "bigint") return null

    // maxPlancks already leaves the fee and what the account must keep (src/ui/silt/chain)
    if (typeof maxPlancks === "bigint" && formatter.planck > maxPlancks)
      return t("Insufficient balance to cover fee and keep account alive")

    if (staked + formatter.planck < minBond)
      return t("Stake at least {{amount}} {{symbol}}", {
        amount: new BalanceFormatter(minBond, token?.decimals).tokens,
        symbol: token?.symbol,
      })

    if (!isLoading && targets && !targets.length) return t("Select a validator")

    return null
  }, [
    t,
    account?.type,
    error,
    isLoading,
    targets,
    formatter,
    minBond,
    staked,
    maxPlancks,
    token?.decimals,
    token?.symbol,
  ])

  return {
    account,
    token,
    tokenRates,
    targets,
    formatter,
    displayMode,
    accountPicker,
    isFormValid,
    step,
    validatorPicker,
    validator,
    isStaking,
    /** the round now (rounds.ts) */
    round,
    feeToken,
    maxPlancks,
    inputErrorMessage,

    payload: !inputErrorMessage && isFormValid ? payload : null,
    isLoadingPayload: isLoading,
    errorPayload: error,

    feeEstimate,
    isLoadingFeeEstimate: isLoading,
    errorFeeEstimate: error,

    setAddress,
    setTokenId,
    setPlancks,
    setStep,
    toggleDisplayMode,

    setValidator,

    /** the amount typed, in grains */
    plancks,
    /** SILT the account stakes now */
    staked,
    payee,
    setPayee,
  }
}
