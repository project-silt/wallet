import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { SubnetTokenName } from "@ui/domains/Asset/TokenDisplaySymbol"
import { SignedAmount } from "@ui/domains/Transactions/SignedAmount"
import { cn } from "@ui/util/cn"
import {
  type FC,
  type PropsWithChildren,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"
import { TokenLogo } from "../Asset/TokenLogo"
import { BittensorValidatorName } from "../Portfolio/AssetDetails/DashboardTokenBalances/BittensorValidatorName"
import { TxSubmitButton } from "../Sign/TxSubmitButton/TxSignButton"
import type { TxSubmitButtonTransaction } from "../Sign/TxSubmitButton/types"
import { AddressDisplay } from "./AddressDisplay"
import { useSendFunds } from "./useSendFunds"

/** Once "Max" is sent the most that can be sent is 0: the amount that was sent stays. */
const useSentAmount = () => {
  const { sendMax, maxAmount, transfer } = useSendFunds()
  const amount = sendMax ? maxAmount : transfer
  const [last, setLast] = useState(amount)
  useEffect(() => {
    if (amount?.planck) setLast(amount)
  }, [amount])
  return amount?.planck ? amount : (last ?? amount)
}

const AmountDisplay = () => {
  const { token } = useSendFunds()
  const amount = useSentAmount()

  if (!amount || !token) return <div className="h-12 w-64 animate-pulse rounded-sm bg-grey-750" />

  return (
    <div className="flex w-full items-center justify-end gap-4 text-right">
      <TokenLogo tokenId={token.id} className="text-lg" />
      <SignedAmount tokenId={token.id} planck={amount?.planck} />
    </div>
  )
}

const closePopup = () => window.close()

const ReviewAndSend: FC<PropsWithChildren> = ({ children }) => {
  const { t } = useTranslation()
  const { transaction } = useSendFunds()

  const [isReady, setIsReady] = useState(false)

  useEffect(() => {
    // enable the sign button after 1 second
    const timeout = setTimeout(() => {
      setIsReady(true)
    }, 1_000)

    return () => {
      clearTimeout(timeout)
    }
  }, [])

  const navigate = useNavigate()
  const handleBack = useCallback(() => navigate(-1), [navigate])

  const tx = useMemo<TxSubmitButtonTransaction | null>(
    () => (transaction?.payload ? { platform: "polkadot", payload: transaction.payload } : null),
    [transaction?.payload]
  )

  // Kept while the draft is read again: without it the review is gone, and its result (MC-1).
  const [lastTx, setLastTx] = useState(tx)
  useEffect(() => {
    if (tx) setLastTx(tx)
  }, [tx])

  return (
    <Suspense fallback={<SuspenseTracker name="SendButton" />}>
      <div className="flex min-h-0 w-full grow flex-col" data-testid="send-funds-confirm-button">
        <TxSubmitButton
          label={t("Send")}
          onClose={closePopup}
          onBack={handleBack}
          tx={tx ?? lastTx}
          disabled={!isReady || !tx}
          containerId="main"
        >
          {children}
        </TxSubmitButton>
      </div>
    </Suspense>
  )
}

export const SendFundsConfirmForm = () => {
  const { t } = useTranslation()
  const { from, to, network } = useSendFunds()

  return (
    <div className="flex h-full w-full flex-col items-center px-12 pb-12">
      <ReviewAndSend>
        <div className="flex flex-col rounded bg-grey-900 px-8 py-4 text-body-secondary leading-[140%]">
          <div className="flex h-16 items-center justify-between gap-8 text-body">
            <div className="whitespace-nowrap text-body-secondary">{t("Amount")}</div>
            <AmountDisplay />
          </div>
          <div className="flex h-16 items-center justify-between gap-8">
            <div className="whitespace-nowrap text-body-secondary">{t("From")}</div>
            <AddressDisplay className="h-16" address={from} networkId={network?.id} />
          </div>
          <div className="flex h-16 items-center justify-between gap-8">
            <div className="whitespace-nowrap text-body-secondary">{t("To")}</div>
            <AddressDisplay className="h-16" address={to} networkId={network?.id} />
          </div>
          {/* the network is in the review below */}
          <BittensorAlphaTokenRow />
        </div>
      </ReviewAndSend>
    </div>
  )
}

const BittensorAlphaTokenRow: FC = () => {
  const { t } = useTranslation()
  const { token, hotkey } = useSendFunds()

  if (token?.type !== "substrate-dtao") return null

  // staked tokens: they reach the receiver still staked with this validator (4.4.3)
  if (hotkey)
    return (
      <div
        className="mt-1 mb-2 flex w-full items-center justify-between gap-8 overflow-hidden text-xs"
        data-testid="send-staked-behind"
      >
        <div className="text-body-secondary">{t("Staked behind")}</div>
        <div className="flex min-w-0 text-body">
          <BittensorValidatorName hotkey={hotkey} />
        </div>
      </div>
    )

  return (
    <div className="mt-1 mb-2 flex w-full items-center justify-between gap-8 overflow-hidden text-xs">
      <div className="text-body-secondary">{t("Token")}</div>
      <div
        className={cn(
          "flex min-w-0 whitespace-pre",
          token.netuid === 0 ? "text-alert-warn" : "text-body"
        )}
      >
        <SubnetTokenName name={token.name ?? token.symbol} />
        <BittensorValidatorName hotkey={token.hotkey} prefix=" | " />
      </div>
    </div>
  )
}
