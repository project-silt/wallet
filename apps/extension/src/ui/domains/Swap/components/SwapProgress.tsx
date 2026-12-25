import { getBlockExplorerUrls, type Network } from "@talismn/chaindata-provider"
import { ExternalLinkIcon } from "@talismn/icons"
import { Button } from "@ui/components/Button"
import {
  ProcessAnimation,
  type ProcessAnimationStatus,
} from "@ui/components/ProcessAnimation/ProcessAnimation"
import { rateText, showAmount } from "@ui/silt/chain/units"
import { useFinality, useShownBlock } from "@ui/silt/hooks"
import type { SiltReview } from "@ui/silt/useSiltReview"
import { useNetworks } from "@ui/state/chaindata"
import { type FC, useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useSwap } from "../SwapProvider"
import type { SwapOrder } from "../SwapProvider.internal"
import { readResult, type Side } from "../swap-order"

const getBlockExplorerUrl = (network: Network | undefined | null, hash: string) => {
  if (!network) return null
  return getBlockExplorerUrls(network, { type: "transaction", id: hash })[0] ?? null
}

type SwapStatusDetails = {
  title: string
  subtitle: string
  /** undefined: it neither failed nor is known to have worked */
  animStatus?: ProcessAnimationStatus
  /** show the hash, so it can be looked up elsewhere */
  showHash?: boolean
  /** the order that holds what a trade now couldn't fill */
  waitingId?: bigint
}

const useSwapProgressStatus = (
  order: SwapOrder | null,
  result: SiltReview["result"]
): SwapStatusDetails => {
  const { t } = useTranslation()
  const trade = order?.trade

  return useMemo<SwapStatusDetails>(() => {
    switch (result?.status) {
      // On-chain tx is still pending/processing
      case undefined:
        return {
          title: trade ? t("Swap in progress") : t("Transaction in progress"),
          subtitle: t("Submitting your transaction to the network."),
          animStatus: "processing",
        }
      case "unknown":
        return {
          title: t("Sent, waiting for the result"),
          subtitle: t(
            "The wallet doesn't know the result yet and keeps looking. Don't place it again: check Activity first."
          ),
          animStatus: "processing",
          showHash: true,
        }
      case "unread":
        return {
          title: t("In a block, result not read"),
          subtitle: t(
            "It is in a block, but the wallet couldn't read whether it succeeded. Check your balance and open orders before you place it again."
          ),
          showHash: true,
        }
      case "expired":
        return {
          title: t("Transaction expired"),
          subtitle: t("Its time ran out before it got into a block. Nothing was traded."),
          animStatus: "failure",
        }
      case "failed":
        return {
          title: t("Transaction failed"),
          subtitle: t("The chain refused it: {{error}}. Only the fee was taken.", {
            error: result.outcome.error ?? t("Unknown error"),
          }),
          animStatus: "failure",
        }
      case "in-block": {
        if (!trade)
          return {
            title: t("Order cancelled"),
            subtitle: t("What was left of it and its deposit came back to you."),
            animStatus: "success",
          }

        const done = readResult(result.outcome.events)
        if (!done)
          return {
            title: t("In a block, result not read"),
            subtitle: t(
              "It is in a block, but the wallet couldn't read what it traded. Check your balance and open orders before you place it again."
            ),
            showHash: true,
          }

        const { paid, got, waits, refunded, price, cancelled } = done
        const { symbol } = trade
        const unitOf = (side: Side) => (side === "Buy" ? "SILT" : symbol)
        const unit = unitOf(done.side)
        const subtitle = [
          paid > 0n &&
            t("You traded {{paid}} {{unit}} for {{got}} {{other}}.", {
              paid: showAmount(paid),
              unit,
              got: showAmount(got),
              other: unitOf(done.side === "Buy" ? "Sell" : "Buy"),
            }),
          waits > 0n &&
            t("{{waits}} {{unit}} waits on the order book at {{rate}}.", {
              waits: showAmount(waits),
              unit,
              rate: rateText(symbol, price),
            }),
          refunded > 0n &&
            t("{{refunded}} {{unit}} came back to you.", {
              refunded: showAmount(refunded),
              unit,
            }),
          ...cancelled.map((o) =>
            t(
              "Your order #{{id}} was cancelled: {{refunded}} {{unit}} and its deposit came back.",
              {
                id: String(o.id),
                refunded: showAmount(o.refunded),
                unit: unitOf(o.side),
              }
            )
          ),
        ]
          .filter(Boolean)
          .join(" ")

        if (waits > 0n && trade.isLimit)
          return { title: t("Order placed"), subtitle, animStatus: "success" }
        // Meant as a trade now: what waits can be cancelled here.
        if (waits > 0n)
          return {
            title: paid > 0n ? t("Partly traded") : t("Nothing traded yet"),
            subtitle,
            animStatus: paid > 0n ? "success" : undefined,
            waitingId: done.id,
          }
        if (paid === 0n) return { title: t("Nothing was traded"), subtitle, animStatus: "failure" }
        return { title: t("Swap complete"), subtitle, animStatus: "success" }
      }
    }
  }, [result, trade, t])
}

type SwapProgressProps = {
  hash: string
  onClose: () => void
}

export const SwapProgress: FC<SwapProgressProps> = ({ hash, onClose }) => {
  const { t } = useTranslation()
  const { order, review, gotoForm, reviewCancel } = useSwap()
  const { result, startAgain, canStartAgain } = review
  const { title, subtitle, animStatus, showHash, waitingId } = useSwapProgressStatus(order, result)

  const block =
    result?.status === "unread"
      ? result
      : result && "outcome" in result
        ? result.outcome
        : undefined
  const finality = useFinality(block && { number: block.blockNumber, hash: block.blockHash })
  const [network] = useNetworks()
  // chain height + SiltHeightOffset, as people see it everywhere (BH-5)
  const blockNumber = useShownBlock(block?.blockNumber)

  const explorerUrl = useMemo(() => getBlockExplorerUrl(network, hash), [network, hash])

  const handleStartAgain = useCallback(() => {
    startAgain()
    gotoForm()
  }, [startAgain, gotoForm])

  // Its own transaction, reviewed and confirmed like any other.
  const handleCancelRest = useCallback(() => {
    if (!order || waitingId === undefined) return
    startAgain()
    reviewCancel(order.draft.address, waitingId)
  }, [order, waitingId, startAgain, reviewCancel])
  // After a replaced block the order may have another number, or none.
  const canCancelRest = waitingId !== undefined && canStartAgain && finality !== "replaced"

  return (
    <div
      className="flex h-full min-h-[min(37.5rem,calc(100dvh-2rem))] w-full grow flex-col items-center p-12"
      data-testid="swap-progress"
    >
      <div className="mt-8 font-bold text-body text-lg">{title}</div>
      <div className="mt-12 text-center font-light text-base text-body-secondary [overflow-wrap:anywhere]">
        {subtitle}
      </div>
      {animStatus && <ProcessAnimation status={animStatus} className="mt-18.75 mb-8 h-36.25" />}
      <div className="flex w-full grow flex-col justify-center gap-10 px-10 text-center text-body-secondary">
        <div>
          {blockNumber !== undefined ? (
            <>
              {finality === "final" ? t("Confirmed in") : t("Included in")}{" "}
              {explorerUrl ? (
                <a
                  target="_blank"
                  className="text-grey-200 hover:text-body"
                  href={explorerUrl}
                  rel="noopener"
                >
                  {t("block #{{blockNumber}}", { blockNumber })}{" "}
                  <ExternalLinkIcon className="inline align-text-top" />
                </a>
              ) : (
                <span className="text-body">{t("block #{{blockNumber}}", { blockNumber })}</span>
              )}
            </>
          ) : explorerUrl ? (
            <a
              target="_blank"
              className="text-grey-200 hover:text-body"
              href={explorerUrl}
              rel="noopener"
            >
              {t("View on block explorer")} <ExternalLinkIcon className="inline align-text-top" />
            </a>
          ) : null}
        </div>
        {showHash && (
          <div className="select-text text-xs [overflow-wrap:anywhere]" data-testid="tx-hash">
            {hash}
          </div>
        )}
        {finality === "replaced" && (
          <div className="text-alert-warn text-sm">
            {t("Its block was replaced. Check Activity before you send it again.")}
          </div>
        )}
      </div>
      {result?.status === "expired" && canStartAgain ? (
        <div className="grid w-full grid-cols-2 gap-8">
          <Button onClick={onClose}>{t("Close")}</Button>
          <Button primary onClick={handleStartAgain}>
            {t("Start again")}
          </Button>
        </div>
      ) : canCancelRest ? (
        <div className="grid w-full grid-cols-2 gap-8">
          <Button onClick={onClose}>{t("Close")}</Button>
          <Button className="px-0" primary onClick={handleCancelRest}>
            {t("Cancel the rest")}
          </Button>
        </div>
      ) : (
        <Button fullWidth onClick={onClose}>
          {t("Close")}
        </Button>
      )}
    </div>
  )
}
