import { Modal } from "@ui/components/Modal"
import { PillButton } from "@ui/components/PillButton"
import { Tabs } from "@ui/components/Tabs"
import { WizardModalDialog } from "@ui/components/WizardModalDialog"
import { Address } from "@ui/domains/Account/Address"
import { spread } from "@ui/silt/chain/estimate"
import type { Level, Price } from "@ui/silt/chain/reads"
import { percentText } from "@ui/silt/chain/subnetTools"
import { alphaUnit, bookPrice, formatAmount, rateText } from "@ui/silt/chain/units"
import { useIndexer, useSubnets } from "@ui/silt/hooks"
import { Live } from "@ui/silt/LiveNumber"
import { useAccounts } from "@ui/state/accounts"
import { cn } from "@ui/util/cn"
import { type FC, type ReactNode, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { useOpenOrders } from "../hooks/useOpenOrders"
import { useSwap } from "../SwapProvider"
import type { Side } from "../swap-order"

type View = "book" | "trades" | "orders"

/** The order book, its recent trades and the account's open orders. */
export const SwapMarketModal: FC<{
  isOpen: boolean
  onClose: () => void
}> = ({ isOpen, onClose }) => (
  <Modal containerId="swap-modal" isOpen={isOpen} onDismiss={onClose}>
    <SwapMarketModalContent onClose={onClose} />
  </Modal>
)

const SwapMarketModalContent: FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useTranslation()
  const { netuid, symbol } = useSwap()
  const [selected, setSelected] = useState<View>("book")
  const view = netuid === undefined ? "orders" : selected

  const tabs = useMemo(
    () => [
      ...(netuid === undefined
        ? []
        : [
            { value: "book", label: t("Order book") },
            { value: "trades", label: t("Recent trades") },
          ]),
      { value: "orders", label: t("My open orders") },
    ],
    [netuid, t]
  )

  return (
    <WizardModalDialog
      className="border-none"
      title={netuid === undefined ? t("My open orders") : `${symbol} / SILT`}
      onBackClick={onClose}
    >
      <div className="flex flex-col gap-8">
        <Tabs tabs={tabs} selected={view} onChange={(v) => setSelected(v as View)} />
        {view === "orders" ? (
          <OpenOrders />
        ) : view === "trades" ? (
          <RecentTrades />
        ) : (
          <OrderBook onPick={onClose} />
        )}
      </div>
    </WizardModalDialog>
  )
}

const Message: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="rounded bg-grey-900 px-6 py-8 text-center text-body-secondary text-sm">
    {children}
  </div>
)

const OrderBook: FC<{ onPick: () => void }> = ({ onPick }) => {
  const { t } = useTranslation()
  const { book, symbol, setIsLimit, setLimitText } = useSwap()

  if (book.error) return <Message>{t("The order book isn't available right now.")}</Message>
  if (!book.data) return <Message>{t("Loading the order book…")}</Message>

  const { asks, bids } = book.data
  /** every level's size in alpha, so both sides compare */
  const size = (l: Level, side: Side) =>
    side === "Sell" || !l.price.n ? l.amount : (l.amount * BigInt(l.price.d)) / BigInt(l.price.n)
  const largest = [...asks.map((l) => size(l, "Sell")), ...bids.map((l) => size(l, "Buy"))].reduce(
    (m, x) => (x > m ? x : m),
    1n
  )
  const row = (l: Level, side: Side) => (
    <button
      type="button"
      key={`${side}-${l.price.n}/${l.price.d}`}
      title={t("Click to use this price.")}
      onClick={() => {
        setIsLimit(true)
        setLimitText(bookPrice(l.price))
        onPick()
      }}
      className="relative flex w-full justify-between gap-8 whitespace-nowrap px-6 py-3 text-sm tabular-nums hover:bg-grey-800"
    >
      <span
        aria-hidden
        className={cn("absolute inset-y-0 right-0", side === "Sell" ? "bg-sell/15" : "bg-buy/15")}
        style={{ width: `${Number((size(l, side) * 100n) / largest)}%` }}
      />
      <span className={cn("relative", side === "Sell" ? "text-sell" : "text-buy")}>
        {bookPrice(l.price)}
      </span>
      <span className="relative text-body">{formatAmount(size(l, side), 4)}</span>
    </button>
  )
  const gap = spread(book.data)

  return (
    <div className="scroll-x rounded bg-grey-900" data-testid="order-book">
      <div className="min-w-[17rem] py-4">
        <div className="flex justify-between px-6 pb-3 text-body-secondary text-xs">
          <span>{t("Price (SILT)")}</span>
          <span>{t("Amount ({{symbol}})", { symbol })}</span>
        </div>
        {!asks.length && (
          <p className="px-6 py-3 text-body-secondary text-xs">{t("Nobody is selling")}</p>
        )}
        {[...asks].reverse().map((l) => row(l, "Sell"))}
        <div className="my-2 border-grey-700 border-y px-6 py-3 text-body-secondary text-xs">
          {gap === undefined
            ? t("No spread yet")
            : t("Spread {{percent}}", { percent: percentText(gap) })}
        </div>
        {bids.map((l) => row(l, "Buy"))}
        {!bids.length && (
          <p className="px-6 py-3 text-body-secondary text-xs">{t("Nobody is buying")}</p>
        )}
      </div>
    </div>
  )
}

type Trade = { block: number; time: number; price: Price; alpha: string; side: Side }

const RecentTrades = () => {
  const { t } = useTranslation()
  const { netuid, symbol } = useSwap()
  const trades = useIndexer<Trade[]>(`trades/${netuid}?limit=12`, netuid !== undefined)

  if (trades.error || (!trades.data && !trades.isLoading))
    return <Message>{t("Recent trades aren't available right now.")}</Message>
  if (!trades.data) return <Message>{t("Loading…")}</Message>
  if (!trades.data.length) return <Message>{t("No trades yet.")}</Message>

  return (
    <div className="scroll-x rounded bg-grey-900 text-body text-sm tabular-nums">
      <div className="min-w-[17rem] py-4">
        <div className="grid grid-cols-3 gap-4 whitespace-nowrap px-6 pb-3 text-body-secondary text-xs">
          <span>{t("Price (SILT)")}</span>
          <span className="text-center">{t("Amount ({{symbol}})", { symbol })}</span>
          <span className="text-right">{t("Time")}</span>
        </div>
        {trades.data.map((trade, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: a block can hold several equal trades
            key={`${trade.block}-${i}`}
            className="grid grid-cols-3 gap-4 whitespace-nowrap px-6 py-3"
          >
            <span className={trade.side === "Buy" ? "text-buy" : "text-sell"}>
              {trade.side === "Buy" ? "▲" : "▼"} {bookPrice(trade.price)}
            </span>
            <span className="text-center">{formatAmount(BigInt(trade.alpha), 4)}</span>
            <span className="text-right text-body-secondary">
              {new Date(trade.time).toLocaleTimeString(undefined, {
                hour: "numeric",
                minute: "2-digit",
              })}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

const OpenOrders = () => {
  const { t } = useTranslation()
  const { fromAddress, reviewCancel } = useSwap()
  const offers = useOpenOrders(fromAddress)
  const accounts = useAccounts("owned")
  const { data: subnets } = useSubnets()
  const symbolOf = (netuid: number) =>
    subnets?.find((s) => s.netuid === netuid)?.symbol ?? alphaUnit(netuid)

  if (offers.error) return <Message>{t("Your orders can't be read right now.")}</Message>
  if (!offers.data) return <Message>{t("Loading…")}</Message>
  if (!offers.data.length) return <Message>{t("No open orders.")}</Message>

  return (
    <div className="flex flex-col gap-4">
      {offers.data.map((o) => (
        <div
          key={String(o.id)}
          className="flex items-center gap-6 rounded bg-grey-900 p-6"
          data-testid="open-order"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
            <span className={o.side === "Buy" ? "text-buy" : "text-sell"}>
              {o.side === "Buy" ? `▲ ${t("Buy")}` : `▼ ${t("Sell")}`} {symbolOf(o.netuid)}
            </span>
            <span className="text-body text-xs">
              <Live>{rateText(symbolOf(o.netuid), o.price)}</Live>
            </span>
            <span className="text-body-secondary text-xs">
              {t("{{amount}} {{unit}} left", {
                amount: formatAmount(o.amount, 4),
                unit: o.side === "Buy" ? "SILT" : symbolOf(o.netuid),
              })}
            </span>
            {!fromAddress && (
              <span className="truncate text-body-secondary text-xs">
                {accounts.find((a) => a.address === o.address)?.name ?? (
                  <Address address={o.address} />
                )}
              </span>
            )}
          </div>
          <PillButton onClick={() => reviewCancel(o.address, o.id, o)}>{t("Cancel")}</PillButton>
        </div>
      ))}
    </div>
  )
}
