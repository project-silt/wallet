import type { WalletTransaction, WalletTransactionDot } from "@core/domains/transactions/types"
import { getBlockExplorerUrls, type Network } from "@talismn/chaindata-provider"
import { ExternalLinkIcon, InfoIcon } from "@talismn/icons"
import { Button } from "@ui/components/Button"
import {
  ProcessAnimation,
  type ProcessAnimationStatus,
} from "@ui/components/ProcessAnimation/ProcessAnimation"
import { useFinality, useShownBlock } from "@ui/silt/hooks"
import { plainError } from "@ui/silt/plainError"
import type { SendResult } from "@ui/silt/submit"
import { useSiltNetwork } from "@ui/state/bittensor"
import { useAnyNetwork, useNetworkById } from "@ui/state/chaindata"
import { useTransaction } from "@ui/state/transactions"
import { type FC, useMemo } from "react"
import { Trans, useTranslation } from "react-i18next"

const getBlockExplorerUrl = (network: Network | undefined | null, hash: string) => {
  if (!network) return null
  return getBlockExplorerUrls(network, { type: "transaction", id: hash })[0] ?? null
}
const useTxStatusDetails = (tx?: WalletTransaction, isTransfer?: boolean) => {
  const { t } = useTranslation()
  const { title, subtitle, animStatus } = useMemo<{
    title: string
    subtitle: string
    animStatus: ProcessAnimationStatus | "none"
  }>(() => {
    // missing tx can occur while loading
    if (!tx)
      return {
        title: "",
        subtitle: "",
        animStatus: "processing",
      }

    switch (tx.status) {
      case "unknown":
        return {
          title: t("Result unknown"),
          subtitle:
            tx.error ??
            t("Transaction was submitted, but Silt Wallet is unable to track its progress."),
          // it isn't known to have failed, so nothing here says it did
          animStatus: "none",
        }
      case "error":
        return {
          title: t("Failure"),
          subtitle: tx.error ? plainError(tx.error) : t("Transaction failed."),
          animStatus: "failure",
        }
      case "success":
        return {
          title: t("Success"),
          subtitle: isTransfer
            ? t("Your transfer was successful!")
            : t("Your transaction was successful!"),
          animStatus: "success",
        }
      case "pending":
        return {
          title: isTransfer ? t("Transfer in progress") : t("Transaction in progress"),
          subtitle: t("This may take a few minutes."),
          animStatus: "processing",
        }
    }
  }, [tx, t, isTransfer])

  return {
    title,
    subtitle,
    animStatus,
  }
}

type TxProgressBaseProps = {
  tx?: WalletTransaction
  /** a send, which has its own words */
  isTransfer?: boolean
  /** these replace what the status alone says */
  title?: string
  message?: string
  /** shown in full, when the user may have to look it up */
  hash?: string
  onStartAgain?: () => void
  className?: string
  blockNumber?: string
  onClose?: () => void
  href?: string | null
}

const TxProgressBase: FC<TxProgressBaseProps> = ({
  tx,
  isTransfer,
  title: customTitle,
  message,
  hash,
  blockNumber: rawBlock,
  href,
  onClose,
  onStartAgain,
}) => {
  const { t } = useTranslation()
  const { title, subtitle, animStatus } = useTxStatusDetails(tx, isTransfer)
  // the numbering people see everywhere: chain height + SiltHeightOffset (BH-5)
  const blockNumber = useShownBlock(rawBlock, tx?.networkId)

  return (
    <div
      className="flex h-full w-full flex-col items-center"
      data-testid="tx-progress"
      data-status={tx?.status}
    >
      <div className="mt-8 font-bold text-body text-lg">{customTitle ?? title}</div>
      <div className="mt-12 text-center font-light text-base text-body-secondary">
        {message ?? subtitle}
        {hash && (
          <div className="mt-8 break-all font-mono text-xs" data-testid="tx-hash">
            {hash}
          </div>
        )}
      </div>
      {animStatus === "none" ? (
        <InfoIcon className="mt-18.75 mb-8 h-36.25 text-3xl text-body-secondary" />
      ) : (
        <ProcessAnimation status={animStatus} className="mt-18.75 mb-8 h-36.25" />
      )}
      <div className="flex w-full grow flex-col justify-center gap-10 px-10 text-center text-body-secondary">
        <div>
          {blockNumber ? (
            <>
              {tx?.confirmed ? t("Confirmed in") : t("Included in")}{" "}
              {href ? (
                <a
                  target="_blank"
                  className="text-grey-200 hover:text-body"
                  href={href}
                  rel="noopener"
                >
                  {t("block #{{blockNumber}}", { blockNumber })}{" "}
                  <ExternalLinkIcon className="inline align-text-top" />
                </a>
              ) : (
                <span className="text-body">{t("block #{{blockNumber}}", { blockNumber })}</span>
              )}
            </>
          ) : href ? (
            <Trans t={t}>
              View transaction on{" "}
              <a
                target="_blank"
                className="text-grey-200 hover:text-body"
                href={href}
                rel="noopener"
              >
                block explorer <ExternalLinkIcon className="inline align-text-top" />
              </a>
            </Trans>
          ) : null}
        </div>
        <div className="h-[2.25rem]">
          {tx?.status === "success" && !tx?.confirmed && (
            <div className="h-[2.25rem] animate-pulse text-secondary">
              {t("You may close this window or wait for the transaction to be confirmed")}
            </div>
          )}
        </div>
      </div>
      {onStartAgain && (
        <Button fullWidth className="mb-8" onClick={onStartAgain}>
          {t("Start again")}
        </Button>
      )}
      <Button fullWidth onClick={onClose}>
        {t("Close")}
      </Button>
    </div>
  )
}

type TxProgressDotProps = {
  tx: WalletTransactionDot
  onClose?: () => void
  className?: string
}

const TxProgressDot: FC<TxProgressDotProps> = ({ tx, onClose, className }) => {
  const chain = useNetworkById(tx.networkId)
  const href = useMemo(() => getBlockExplorerUrl(chain, tx.hash), [chain, tx.hash])

  return (
    <TxProgressBase
      tx={tx}
      className={className}
      onClose={onClose}
      blockNumber={tx.blockNumber}
      href={href}
    />
  )
}

type SendResultProgressProps = {
  isTransfer?: boolean
  /** what to say once it went through (a stake: when it starts earning) */
  successNote?: string
  account: string
  hash: `0x${string}`
  /** undefined: on its way to a block */
  result?: SendResult
  onClose?: () => void
  onStartAgain?: () => void
}

/** What became of a transaction this screen just sent. `result` settles by itself. */
export const SendResultProgress: FC<SendResultProgressProps> = ({
  isTransfer,
  successNote,
  account,
  hash,
  result,
  onClose,
  onStartAgain,
}) => {
  const { t } = useTranslation()
  const network = useSiltNetwork()
  const chain = useNetworkById(network.id)
  const outcome = result && "outcome" in result ? result.outcome : undefined
  const finality = useFinality(outcome && { number: outcome.blockNumber, hash: outcome.blockHash })
  const status = result?.status

  const tx: WalletTransactionDot = {
    id: hash,
    platform: "polkadot",
    networkId: network.id,
    account,
    hash,
    status:
      status === "in-block"
        ? "success"
        : status === "failed" || status === "expired"
          ? "error"
          : status === "unread"
            ? "unknown"
            : "pending",
    confirmed: finality === "final",
    timestamp: Date.now(),
    blockNumber: (result?.status === "unread"
      ? result.blockNumber
      : outcome?.blockNumber
    )?.toString(),
    fee: outcome?.fee?.toString(),
    error: outcome?.error,
  }

  const { title, message } = ((): { title?: string; message?: string } => {
    if (status === "unknown")
      return {
        title: t("Sent, waiting for the result"),
        message: t(
          "The wallet doesn't know yet whether it went through, and keeps looking. Don't send it again."
        ),
      }
    if (status === "unread")
      return {
        title: t("It is in a block"),
        message: t(
          "The wallet couldn't read whether it succeeded. Check its hash in an explorer before you send it again."
        ),
      }
    if (status === "failed" && outcome?.error)
      return {
        message: t("The chain refused it: {{error}}. Only the fee was taken.", {
          error: plainError(outcome.error).replace(/\.+$/, ""),
        }),
      }
    if (status === "expired")
      return { message: t("It was never included in a block. Nothing was paid.") }
    if (finality === "replaced")
      return { message: t("Its block was replaced. Check Activity before you send it again.") }
    if (status === "in-block" && successNote) return { message: successNote }
    return {}
  })()

  return (
    <TxProgressBase
      isTransfer={isTransfer}
      tx={tx}
      title={title}
      message={message}
      hash={status === "unknown" || status === "unread" ? hash : undefined}
      blockNumber={tx.blockNumber}
      href={getBlockExplorerUrl(chain, hash)}
      onClose={onClose}
      onStartAgain={status === "expired" ? onStartAgain : undefined}
    />
  )
}

type TxProgressProps = {
  hash: string
  networkIdOrHash: string
  onClose?: () => void
  className?: string
}

export const TxProgress: FC<TxProgressProps> = ({ hash, networkIdOrHash, onClose, className }) => {
  const tx = useTransaction(hash)
  const network = useAnyNetwork(networkIdOrHash)

  // tx is null if not found in db
  if (tx === null) {
    const href = getBlockExplorerUrl(network, hash)
    return <TxProgressBase href={href} className={className} onClose={onClose} />
  }

  switch (tx?.platform) {
    case "polkadot":
      return <TxProgressDot tx={tx} onClose={onClose} className={className} />
    default:
      return null
  }
}
