// SPDX-License-Identifier: GPL-3.0-or-later
import { getBlockExplorerUrls } from "@talismn/chaindata-provider"
import { ExternalLinkIcon } from "@talismn/icons"
import { Button } from "@ui/components/Button"
import { ProcessAnimation } from "@ui/components/ProcessAnimation/ProcessAnimation"
import { useShownBlock } from "@ui/silt/hooks"
import { plainError } from "@ui/silt/plainError"
import type { SiltReview } from "@ui/silt/useSiltReview"
import { useNetworkById } from "@ui/state/chaindata"
import { type FC, type ReactNode, useMemo } from "react"
import { useTranslation } from "react-i18next"

/**
 * TxProgress for a transaction this page sent: it shows what really became of it. It never offers to send one
 * again whose result isn't known.
 */
export const SiltTxProgress: FC<{
  result: SiltReview["result"]
  networkId: string
  onClose: () => void
  /** back to the review step, for one that expired */
  onStartAgain: () => void
  /** what the user must still know or do once it has succeeded */
  successNotice?: ReactNode
}> = ({ result, networkId, onClose, onStartAgain, successNotice }) => {
  const { t } = useTranslation()
  const network = useNetworkById(networkId)

  const { title, subtitle, animStatus } = useMemo(() => {
    switch (result?.status) {
      case "in-block":
        return {
          title: t("Success"),
          subtitle: t("Your transaction was successful!"),
          animStatus: "success" as const,
        }
      case "failed":
        return {
          title: t("Failure"),
          subtitle: result.outcome.error
            ? plainError(result.outcome.error)
            : t("Transaction failed."),
          animStatus: "failure" as const,
        }
      case "expired":
        return {
          title: t("Expired"),
          subtitle: t("The network didn't take this transaction in time. Nothing happened."),
          animStatus: "failure" as const,
        }
      case "unread":
        return {
          title: t("In a block, result not read"),
          subtitle: t(
            "The transaction is in a block, but the wallet couldn't read whether it succeeded. Check it on the block explorer before sending another."
          ),
          animStatus: "processing" as const,
        }
      case "unknown":
        return {
          title: t("Sent, waiting for the result"),
          subtitle: t(
            "The transaction was sent and its result isn't known yet. Don't send it again. The wallet keeps looking for it."
          ),
          animStatus: "processing" as const,
        }
      default:
        return {
          title: t("Transaction in progress"),
          subtitle: t("This usually takes a few seconds."),
          animStatus: "processing" as const,
        }
    }
  }, [result, t])

  // chain height + SiltHeightOffset, as people see it everywhere (BH-5)
  const blockNumber = useShownBlock(
    result?.status === "in-block" || result?.status === "failed"
      ? result.outcome.blockNumber
      : result?.status === "unread"
        ? result.blockNumber
        : undefined
  )
  const href =
    network && result?.hash
      ? getBlockExplorerUrls(network, { type: "transaction", id: result.hash })[0]
      : undefined

  return (
    <div className="flex h-full w-full flex-col items-center" data-testid="tx-progress">
      <div className="mt-8 font-bold text-body text-lg">{title}</div>
      <div className="wrap-anywhere mt-12 text-center font-light text-base text-body-secondary">
        {subtitle}
      </div>
      {result?.status === "in-block" && successNotice && (
        <div className="mt-8 w-full text-body-secondary">{successNotice}</div>
      )}
      <ProcessAnimation
        status={animStatus}
        className={
          successNotice && result?.status === "in-block"
            ? "my-6 h-24 shrink-0"
            : "mt-18.75 mb-8 h-36.25"
        }
      />
      <div className="flex w-full grow flex-col justify-center gap-6 px-10 text-center text-body-secondary">
        {blockNumber !== undefined && (
          <div>
            {t("Included in")}{" "}
            <span className="text-body">{t("block #{{blockNumber}}", { blockNumber })}</span>
          </div>
        )}
        {result?.hash && (
          <div className="wrap-anywhere select-text text-xs" data-testid="tx-hash">
            {result.hash}
          </div>
        )}
        {href && (
          <a
            target="_blank"
            className="text-grey-200 hover:text-body"
            href={href}
            rel="noopener"
            data-testid="tx-link"
          >
            {t("View transaction on block explorer")}{" "}
            <ExternalLinkIcon className="inline align-text-top" />
          </a>
        )}
      </div>
      <div className="flex w-full gap-8">
        <Button fullWidth onClick={onClose}>
          {t("Close")}
        </Button>
        {result?.status === "expired" && (
          <Button primary fullWidth onClick={onStartAgain}>
            {t("Start again")}
          </Button>
        )}
      </div>
    </div>
  )
}
