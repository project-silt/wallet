import type { Address } from "@core/types/base"
import { bind } from "@react-rxjs/core"
import { BalanceFormatter } from "@talismn/balances"
import type { TokenId } from "@talismn/chaindata-provider"
import { useFeeToken } from "@ui/domains/SendFunds/useFeeToken"
import { useAccountByAddress } from "@ui/state/accounts"
import { useBalance } from "@ui/state/balances"
import { useToken } from "@ui/state/chaindata"
import { useTokenRates } from "@ui/state/tokenRates"
import { useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { BehaviorSubject } from "rxjs"

import { useGetUnbondInfo } from "../shared/useGetUnbondInfo"

type WizardState = {
  address: Address | null
  tokenId: TokenId | null
}

const DEFAULT_STATE: WizardState = {
  address: null,
  tokenId: null,
}

const wizardState$ = new BehaviorSubject(DEFAULT_STATE)

const setWizardState = (state: WizardState) => wizardState$.next(state)

const [useWizardState] = bind(wizardState$)

export const useResetUnbondWizard = () => {
  return useCallback(
    (init: Pick<WizardState, "address" | "tokenId">) =>
      setWizardState({ ...DEFAULT_STATE, ...init }),
    []
  )
}

export const useUnbondWizard = () => {
  const { t } = useTranslation()

  const { address, tokenId } = useWizardState()

  const balance = useBalance(address, tokenId)
  const account = useAccountByAddress(address)
  const token = useToken(tokenId)
  const feeToken = useFeeToken(token?.id)
  const tokenRates = useTokenRates(tokenId)

  const { plancksToUnbond, targets, payload, canPayFee, feeEstimate, isLoading, error } =
    useGetUnbondInfo({ address: account?.address })

  const amountToUnbond = useMemo(
    () =>
      typeof plancksToUnbond === "bigint"
        ? new BalanceFormatter(plancksToUnbond, token?.decimals, tokenRates)
        : null,
    [plancksToUnbond, token?.decimals, tokenRates]
  )

  const errorMessage = useMemo(() => {
    if (error) return error.message

    if (plancksToUnbond === 0n) return t("There is no balance to unstake")

    if (canPayFee === false) return t("Insufficient balance to cover fee")

    return null
  }, [canPayFee, error, plancksToUnbond, t])

  return {
    token,
    targets,
    account,
    balance,
    feeToken,
    tokenRates,
    amountToUnbond,

    payload: !errorMessage ? payload : null,
    isLoadingPayload: isLoading,
    errorPayload: error,

    feeEstimate,
    isLoadingFeeEstimate: isLoading,
    errorFeeEstimate: error,

    errorMessage,
  }
}
