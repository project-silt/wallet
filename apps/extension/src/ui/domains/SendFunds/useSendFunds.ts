import { log } from "@common/log"
import { BalanceFormatter } from "@talismn/balances"
import { formatDecimals } from "@talismn/util"
import { useSendFundsWizard } from "@ui/apps/popup/pages/SendFunds/context"
import { useAccountByAddress } from "@ui/state/accounts"
import { useBalance } from "@ui/state/balances"
import { useNetworkById, useToken } from "@ui/state/chaindata"
import { useTokenRates } from "@ui/state/tokenRates"
import { isTransferableToken } from "@ui/util/isTransferableToken"
import { provideContext } from "@ui/util/provideContext"
import { useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"

import type { SendFundsTransactionProps } from "./types"
import { useFeeToken } from "./useFeeToken"
import { useSendFundsTransactionDot } from "./useSendFundsTransactionDot"

const useSendFundsTransaction = () => {
  const { from, to, tokenId, amount, allowReap, sendMax, hotkey } = useSendFundsWizard()

  const inputs = useMemo<SendFundsTransactionProps>(() => {
    return { tokenId, from, to, value: amount, sendMax, allowReap, hotkey }
  }, [allowReap, amount, from, sendMax, to, tokenId, hotkey])

  return useSendFundsTransactionDot(inputs)
}

const useSendFundsProvider = () => {
  const { t } = useTranslation()
  const { from, to, tokenId, amount, allowReap, sendMax, hotkey, set } = useSendFundsWizard()

  const fromAccount = useAccountByAddress(from)
  const token = useToken(tokenId)
  const tokenRates = useTokenRates(tokenId)
  const balance = useBalance(from as string, tokenId as string)
  const network = useNetworkById(token?.networkId)
  const feeToken = useFeeToken(tokenId)
  const feeTokenBalance = useBalance(from as string, feeToken?.id as string)
  const feeTokenRates = useTokenRates(feeToken?.id)

  const transaction = useSendFundsTransaction()

  const transfer = useMemo(() => {
    if (!token) return null
    if (sendMax)
      // substrate send max is dynamic
      return transaction?.maxAmount
        ? new BalanceFormatter(transaction.maxAmount, token.decimals, tokenRates)
        : null
    else if (amount) return new BalanceFormatter(amount, token.decimals, tokenRates)
    return null
  }, [amount, sendMax, token, tokenRates, transaction])

  const maxAmount = useMemo(
    () =>
      token && transaction?.maxAmount
        ? new BalanceFormatter(transaction?.maxAmount, token.decimals, tokenRates)
        : null,
    [transaction?.maxAmount, token, tokenRates]
  )

  const estimatedFee = useMemo(
    () =>
      feeToken && transaction?.estimatedFee
        ? new BalanceFormatter(transaction.estimatedFee, feeToken.decimals, feeTokenRates)
        : null,
    [feeToken, feeTokenRates, transaction?.estimatedFee]
  )

  const { isValid, error, errorDetails } = useMemo<{
    isValid: boolean
    error: string | undefined
    errorDetails?: string
  }>(() => {
    try {
      if (fromAccount?.type === "watch-only")
        return {
          isValid: false,
          error: t("Cannot send from a watched account"),
        }

      if (token && !isTransferableToken(token))
        return {
          isValid: false,
          error: t("{{symbol}} transfers are not supported at this time", { symbol: token.symbol }),
        }

      // said before review, as the chain would refuse it (TransferDisallowed)
      if (hotkey && transaction?.stake?.transfersOff)
        return {
          isValid: false,
          error: t("This subnet's owner has turned off sending staked {{symbol}}.", {
            symbol: token?.symbol,
          }),
        }

      if (transaction?.error)
        return {
          isValid: false,
          error: t("Failed to validate transaction"),
          errorDetails: transaction.error.message,
        }

      if (
        !transaction?.payload ||
        !token ||
        !feeToken ||
        !transfer ||
        !maxAmount ||
        !estimatedFee ||
        !feeTokenBalance
      )
        return {
          isValid: false,
          error:
            transfer && maxAmount && transfer.planck > maxAmount.planck
              ? t("Insufficient {{symbol}}", { symbol: token?.symbol })
              : undefined,
        }

      // maxAmount already leaves the fee and what the account must keep (src/ui/silt/chain)
      if (transfer.planck > maxAmount.planck)
        return { isValid: false, error: t("Insufficient {{symbol}}", { symbol: token.symbol }) }

      // alpha is sent, but its fee is paid in SILT
      if (feeToken.id !== token.id && feeTokenBalance.transferable.planck < estimatedFee.planck)
        return {
          isValid: false,
          error: t("Insufficient {{symbol}} to pay for fees", { symbol: feeToken.symbol }),
        }

      const minimum = new BalanceFormatter(transaction.minAmount ?? "0", token.decimals)
      if (transfer.planck < minimum.planck)
        return {
          isValid: false,
          error: t("Please send a minimum of {{value}} {{symbol}}", {
            value: formatDecimals(minimum.tokens),
            symbol: token.symbol,
          }),
        }

      return { isValid: true, error: undefined }
    } catch (err) {
      log.error("checkIsValid", { err })
      return { isValid: false, error: t("Failed to validate") }
    }
  }, [
    estimatedFee,
    feeToken,
    feeTokenBalance,
    fromAccount?.type,
    hotkey,
    maxAmount,
    t,
    token,
    transaction,
    transfer,
  ])

  const isLoading = transaction?.isLoading
  const isEstimatingMaxAmount = sendMax && !transaction?.maxAmount

  const onSendMaxClick = useCallback(() => {
    if (!token || !transaction?.maxAmount) return

    set("amount", transaction.maxAmount)
    set("sendMax", true)
  }, [transaction?.maxAmount, set, token])

  return {
    from,
    to,
    tokenId,
    hotkey,
    amount,
    transfer,
    sendMax,
    allowReap,
    onSendMaxClick,
    network,
    transaction,
    token,
    balance,
    tokenRates,
    maxAmount,
    estimatedFee,
    feeToken,
    feeTokenBalance,
    feeTokenRates,
    isLoading,
    error,
    errorDetails,
    isValid,
    isEstimatingMaxAmount,
  }
}

export const [SendFundsProvider, useSendFunds] = provideContext(useSendFundsProvider)
