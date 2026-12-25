import { IS_FIREFOX } from "@common/constants"
import { isTxInfoStaking, isTxInfoTransfer } from "@core/domains/transactions/exports"
import type { TransactionStatus, WalletTransaction } from "@core/domains/transactions/types"
import { BalanceFormatter } from "@talismn/balances"
import type { NetworkId, Token } from "@talismn/chaindata-provider"
import { ArrowRightIcon, LoaderIcon } from "@talismn/icons"
import { planckToTokens } from "@talismn/util"
import { useVirtualizer } from "@tanstack/react-virtual"
import { DistanceToNow } from "@ui/components/DistanceToNow"
import { useScrollContainer } from "@ui/components/ScrollContainer"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { Fiat } from "@ui/domains/Asset/Fiat"
import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import { Tokens } from "@ui/domains/Asset/Tokens"
import { NetworkLogo } from "@ui/domains/Networks/NetworkLogo"
import { useFaviconUrl } from "@ui/hooks/useFaviconUrl"
import { listTitle } from "@ui/silt/activity"
import { isSilt } from "@ui/silt/tokens"
import { useNetworkById, useToken } from "@ui/state/chaindata"
import { useSelectedCurrency } from "@ui/state/settings"
import { useTokenRates } from "@ui/state/tokenRates"
import { cn } from "@ui/util/cn"
import { IS_POPUP } from "@ui/util/constants"
import { type FC, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { ShortTitle } from "../SiltReviewDetails"
import { useTxHistory } from "./TxHistoryContext"
import { TxHistoryModal } from "./TxHistoryModal"

export const TxHistoryList = () => {
  const { isLoading, transactions } = useTxHistory()
  const { t } = useTranslation()

  const [selectedTxId, setSelectedTxId] = useState<string>()
  const [dismissingTxIds, setDismissingTxIds] = useState<Set<string>>(() => new Set())

  const selectedTx = useMemo(
    () => transactions.find((tx) => tx.id === selectedTxId),
    [selectedTxId, transactions]
  )

  const handleSelectTx = useCallback((tx: WalletTransaction) => {
    setSelectedTxId(tx.id)
  }, [])

  const handleCloseModal = useCallback(() => {
    setSelectedTxId(undefined)
  }, [])

  useEffect(() => {
    if (!selectedTxId) return
    if (!transactions.some((tx) => tx.id === selectedTxId)) {
      setSelectedTxId(undefined)
    }
  }, [selectedTxId, transactions])

  useEffect(() => {
    setDismissingTxIds((prev) => {
      let mutated = false
      const next = new Set(prev)
      prev.forEach((id) => {
        if (transactions.some((tx) => tx.id === id)) return
        next.delete(id)
        mutated = true
      })

      return mutated ? next : prev
    })
  }, [transactions])

  return (
    <div className="pb-4">
      <TransactionRows
        transactions={transactions}
        dismissingTxIds={dismissingTxIds}
        onSelectTx={handleSelectTx}
      />

      {!isLoading && !transactions.length && (
        <div className="flex h-40 w-full flex-col items-center justify-center rounded-sm bg-grey-900 text-body-disabled text-sm">
          {t("No activity yet.")}
        </div>
      )}
      {isLoading && <TransactionRowShimmer />}

      <TxHistoryModal tx={selectedTx} isOpen={!!selectedTxId} onClose={handleCloseModal} />
    </div>
  )
}

type TransactionRowsProps = {
  transactions: WalletTransaction[]
  dismissingTxIds: Set<string>
  onSelectTx: (tx: WalletTransaction) => void
}

const TransactionRows: FC<TransactionRowsProps> = ({ transactions, onSelectTx }) => {
  const { ref: refContainer } = useScrollContainer()
  const ref = useRef<HTMLDivElement>(null)

  const virtualizer = useVirtualizer({
    count: transactions.length,
    // the list changes as the indexer answers: a row keeps its own entry
    getItemKey: (index) => transactions[index]?.id ?? index,
    estimateSize: () => (IS_POPUP ? 52 : 58),
    overscan: 5,
    getScrollElement: () => refContainer?.current ?? document.getElementById("main"),
    gap: 8,
  })

  return (
    <div ref={ref}>
      <div
        className="relative w-full"
        style={{
          height: `${virtualizer.getTotalSize()}px`,
        }}
      >
        {virtualizer.getVirtualItems().map((item) => {
          const tx = transactions[item.index]
          if (!tx) return null

          return (
            <div
              data-testid="tx-history-row-transaction"
              key={item.key}
              className="absolute top-0 left-0 w-full"
              style={{
                height: `${item.size}px`,
                transform: `translateY(${item.start}px)`,
              }}
            >
              <TransactionRow tx={tx} onSelectTx={onSelectTx} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

type TransactionRowProps = {
  tx: WalletTransaction
  onSelectTx: (tx: WalletTransaction) => void
}

const Favicon: FC<{ siteUrl: string; className?: string }> = ({ siteUrl, className }) => {
  const iconUrl = useFaviconUrl(siteUrl)
  const [isError, setError] = useState(false)

  const handleError = useCallback(() => {
    setError(true)
  }, [])

  if (!iconUrl) return null
  if (isError) return <NetworkLogo className={className} />

  return (
    <img
      loading="lazy"
      src={iconUrl}
      crossOrigin={IS_FIREFOX ? undefined : "anonymous"}
      className={className}
      alt=""
      onError={handleError}
    />
  )
}

const TxIconContainer = ({
  className,
  tooltip,
  networkId,
  children,
}: {
  className?: string
  tooltip?: string | null
  networkId?: NetworkId
  children?: ReactNode
}) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <div className={cn("relative h-16 w-16 shrink-0", className)}>
        {children}
        {!!networkId && (
          <NetworkLogo
            networkId={networkId}
            className="absolute! top-[-4px] right-[-4px] h-8 w-8 rounded-full border border-grey-800 bg-grey-900"
          />
        )}
      </div>
    </TooltipTrigger>
    {!!tooltip && (
      <TooltipContent className="z-20 rounded-xs bg-grey-700 p-3 text-xs shadow-xs">
        {tooltip}
      </TooltipContent>
    )}
  </Tooltip>
)

const TransactionLogo: FC<{
  siteUrl?: string | null
  networkId?: NetworkId
  networkName?: string
  swap?: {
    fromToken: Token
    fromTooltip?: string
    toToken: Token
    toTooltip?: string
  }
  transferToken?: Token
}> = ({ siteUrl, networkId, networkName, swap, transferToken }) => {
  if (siteUrl) {
    return (
      <TxIconContainer tooltip={siteUrl} networkId={networkId}>
        <Favicon siteUrl={siteUrl} className="size-16!" />
      </TxIconContainer>
    )
  }

  if (swap) {
    return (
      <div className="z-0 flex items-center">
        <TxIconContainer
          tooltip={swap.fromTooltip}
          networkId={swap.fromToken.networkId}
          className="z-10" // badge is on top right so we need the left token to be above the right token
        >
          <TokenLogo tokenId={swap.fromToken.id} className="size-16!" />
        </TxIconContainer>
        <TxIconContainer
          className="-ml-4"
          tooltip={swap.toTooltip}
          networkId={swap.toToken.networkId}
        >
          <TokenLogo tokenId={swap.toToken.id} className="size-16!" />
        </TxIconContainer>
      </div>
    )
  }

  if (transferToken) {
    return (
      <TxIconContainer
        tooltip={networkName ? `${transferToken.symbol} on ${networkName}` : undefined}
        networkId={networkId}
      >
        <TokenLogo tokenId={transferToken.id} className="size-16!" />
      </TxIconContainer>
    )
  }

  return (
    <TxIconContainer tooltip={networkName}>
      <NetworkLogo networkId={networkId} className="size-16!" />
    </TxIconContainer>
  )
}

const TransactionStatusLabel: FC<{ status: TransactionStatus }> = ({ status }) => {
  const { t } = useTranslation()

  switch (status) {
    case "error":
      return <span className="text-brand-orange">{t("Failed")}</span>
    case "pending":
      return (
        <>
          <span>{t("Submitting")} </span>
          <LoaderIcon className="animate-spin-slow text-body-disabled" />
        </>
      )
    case "success":
      return <span>{t("Confirmed")}</span>
    case "unknown":
      return <span>{t("Unknown")}</span>
  }
}

const TransactionRowBase: FC<{
  logo: ReactNode
  status: ReactNode
  wen: ReactNode
  tokens: ReactNode
  fiat: ReactNode
  onClick?: () => void
}> = ({ logo, status, wen, tokens, fiat, onClick }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        "relative z-0 flex w-full grow items-center rounded-sm bg-grey-850 text-left hover:bg-grey-800",
        IS_POPUP ? "h-13 gap-6 px-6" : "h-14.5 gap-8 px-8"
      )}
    >
      {logo}
      <div className="flex w-full min-w-0 grow justify-between gap-8 leading-paragraph">
        {/* a long title gives way to the amount */}
        <div className="flex min-w-0 flex-col items-start justify-center">
          <div
            className={cn(
              "flex h-10 items-center gap-2 font-bold text-body",
              IS_POPUP ? "text-sm" : "text-base"
            )}
          >
            {status}
          </div>
          <div className={cn("w-full text-body-disabled", IS_POPUP ? "text-xs" : "text-sm")}>
            {wen}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end justify-center text-right">
          <div className={cn("text-body", IS_POPUP ? "text-sm" : "text-base")}>{tokens}</div>
          <div className={cn("text-body-disabled", IS_POPUP ? "text-xs" : "text-sm")}>{fiat}</div>
        </div>
      </div>
    </button>
  )
}

const TransactionRow: FC<TransactionRowProps> = ({ tx, onSelectTx }) => {
  const network = useNetworkById(tx.networkId)

  const txTransfer = isTxInfoTransfer(tx.txInfo) ? tx.txInfo : undefined
  const txSwap = isTxInfoStaking(tx.txInfo) ? tx.txInfo : undefined
  const txChange = tx.txInfo?.type === "silt-change" ? tx.txInfo : undefined
  // a trade: what was paid, then what came in
  const changes = useMemo(
    () =>
      [...(txChange?.changes ?? [])].sort(
        (a, b) => Number(b.amount.startsWith("-")) - Number(a.amount.startsWith("-"))
      ),
    [txChange]
  )
  const paid = changes.find((c) => c.amount.startsWith("-"))
  const got = changes.find((c) => !c.amount.startsWith("-"))
  const changeFrom = useToken(paid && got ? paid.tokenId : undefined)
  const changeTo = useToken(paid && got ? got.tokenId : undefined)

  const tokenId = txTransfer?.tokenId || txSwap?.fromTokenId || changes[0]?.tokenId

  const token = useToken(tokenId)
  const tokenRates = useTokenRates(tokenId)
  const currency = useSelectedCurrency()

  const { isTransfer, amount } = useMemo(() => {
    const isTransfer = token && txTransfer

    return {
      isTransfer,
      amount: isTransfer
        ? new BalanceFormatter(txTransfer?.value, token.decimals, tokenRates)
        : null,
    }
  }, [token, tokenRates, txTransfer])

  const fromToken = useToken(txSwap?.fromTokenId)
  const fromNetwork = useNetworkById(fromToken?.networkId)
  const toToken = useToken(txSwap?.toTokenId)
  const toNetwork = useNetworkById(toToken?.networkId)

  const handleRowClick = useCallback(() => onSelectTx(tx), [onSelectTx, tx])

  const changeSwap =
    changeFrom && changeTo ? { fromToken: changeFrom, toToken: changeTo } : undefined
  // a settled entry is named by what it did; one still waiting or that failed, by its state
  const named = tx.status === "success" && !!tx.label

  return (
    <TransactionRowBase
      onClick={handleRowClick}
      logo={
        <TransactionLogo
          siteUrl={tx.siteUrl}
          networkId={network?.id}
          networkName={network?.name}
          swap={
            txSwap && fromToken && toToken
              ? {
                  fromToken,
                  fromTooltip: `${fromToken.name}${fromNetwork?.name ? ` on ${fromNetwork.name}` : ""}`,
                  toToken,
                  toTooltip: `${toToken.name}${toNetwork?.name ? ` on ${toNetwork.name}` : ""}`,
                }
              : changeSwap
          }
          transferToken={(isTransfer || (txChange && !changeSwap)) && token ? token : undefined}
        />
      }
      status={
        named ? (
          <span className="truncate">
            <ShortTitle text={listTitle(tx.label!)} />
          </span>
        ) : (
          <TransactionStatusLabel status={tx.status} />
        )
      }
      wen={
        <div className="flex whitespace-pre">
          {!!tx.label && !named && (
            <span className="truncate text-body-secondary">
              <ShortTitle text={listTitle(tx.label)} />
            </span>
          )}
          <span className="shrink-0">
            {!!tx.label && !named && " · "}
            <DistanceToNow timestamp={tx.timestamp} />
          </span>
        </div>
      }
      tokens={
        txChange ? (
          <ChangeAmounts
            changes={changes.slice(0, 2)}
            // staking rewards with 4 decimals, as siltapp: small payouts don't read as 0.00
            fixed={tx.id.startsWith("reward:") ? 4 : undefined}
          />
        ) : txSwap && fromToken && toToken ? (
          <div className="flex flex-col">
            <div className="flex items-center justify-end gap-1">
              <Tokens
                className="pointer-events-none"
                amount={planckToTokens(txSwap.fromAmount, fromToken.decimals)}
                decimals={fromToken.decimals}
                symbol={fromToken.symbol}
                noCountUp
                noTooltip
                isBalance
              />
              <ArrowRightIcon className="text-body-inactive" />
            </div>
            <Tokens
              className="pointer-events-none"
              amount={planckToTokens(txSwap.toAmount, toToken.decimals)}
              decimals={toToken.decimals}
              symbol={toToken.symbol}
              noCountUp
              noTooltip
              isBalance
            />
          </div>
        ) : (
          !!amount &&
          !!token && (
            <Tokens
              className="pointer-events-none"
              amount={amount.tokens}
              decimals={token.decimals}
              noCountUp
              noTooltip
              symbol={token.symbol}
              isBalance
            />
          )
        )
      }
      fiat={
        isTransfer &&
        !!amount &&
        !isSilt(tokenId) &&
        !!amount.fiat(currency) && <Fiat isEstimate amount={amount} noCountUp isBalance />
      }
    />
  )
}

/** Signed amounts: "+1.5 SILT", or a trade as "−0.4 SILT →" over "+15.3 SN8". */
const ChangeAmounts: FC<{ changes: { tokenId: string; amount: string }[]; fixed?: number }> = ({
  changes,
  fixed,
}) => (
  <div className="flex flex-col">
    {changes.map((c, i) => (
      <ChangeAmount
        key={c.tokenId}
        {...c}
        arrow={changes.length > 1 && i === 0 && c.amount.startsWith("-")}
        fixed={fixed}
      />
    ))}
  </div>
)

const ChangeAmount: FC<{ tokenId: string; amount: string; arrow?: boolean; fixed?: number }> = ({
  tokenId,
  amount,
  arrow,
  fixed,
}) => {
  const token = useToken(tokenId)
  if (!token) return null
  const out = amount.startsWith("-")
  return (
    <div className={cn("flex items-center justify-end gap-1", !out && "text-alert-success")}>
      <span className="whitespace-nowrap">
        {out ? "\u2212" : "+"}
        <Tokens
          className="pointer-events-none"
          amount={planckToTokens(out ? amount.slice(1) : amount, token.decimals)}
          decimals={token.decimals}
          symbol={token.symbol}
          noCountUp
          noTooltip
          isBalance
          fixed={fixed}
        />
      </span>
      {arrow && <ArrowRightIcon className="text-body-inactive" />}
    </div>
  )
}

const TransactionRowShimmer = () => {
  return (
    <TransactionRowBase
      logo={<div className="h-16 w-16 shrink-0 animate-pulse rounded-full bg-grey-800" />}
      status={
        <div className="mb-1 animate-pulse rounded-xs bg-grey-800 text-grey-800 text-sm">
          Dunno yet
        </div>
      }
      wen={
        <div className="mt-1 animate-pulse rounded-xs bg-grey-800 text-grey-800 text-xs">
          Very long time ago
        </div>
      }
      tokens={null}
      fiat={null}
    />
  )
}
