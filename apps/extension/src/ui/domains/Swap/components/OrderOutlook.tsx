// SPDX-License-Identifier: GPL-3.0-or-later
import { useQueries } from "@tanstack/react-query"
import { Skeleton } from "@ui/components/Skeleton"
import type { SiltClient } from "@ui/silt/chain/client"
import type { DecodedCall } from "@ui/silt/chain/describe"
import { lastPrice, type Offer, offersOf, orderBook } from "@ui/silt/chain/reads"
import { alphaUnit, rateText, showAmount } from "@ui/silt/chain/units"
import { useSubnets } from "@ui/silt/hooks"
import { LIVE } from "@ui/silt/live"
import { type FC, useEffect, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { type Outlook, orderOutlook, ordersIn, type SiteOrder } from "../order-outlook"
import { describeOwnOrders } from "../own-orders"
import { percent, readMarket, type Side, withTimeout } from "../swap-order"
import { OwnOrdersWarning } from "./OwnOrdersWarning"
import { SwapWarning } from "./SwapWarning"

type Props = {
  /** the decoded call that will be signed, never what the site says about it */
  call: DecodedCall
  /** the order it changes, if it changes one */
  offer?: Offer
  /** who signs: their own offers never trade with the order */
  signer: string
  /** the client the review was prepared with */
  client: SiltClient
  /** whether everything it has to say is on screen, or said to be unreadable */
  onShown?: (isShown: boolean) => void
}

/**
 * For requests from websites: what each order in the call does on the book right now. Renders
 * nothing when the call holds no order. It informs; it never stops the request.
 */
export const OrderOutlook: FC<Props> = ({ call, offer, signer, client, onShown }) => {
  const { t } = useTranslation()
  const orders = useMemo(() => ordersIn(call, offer), [call, offer])
  const netuids = useMemo(
    () => [...new Set(orders.flatMap((o) => (o ? [o.netuid] : [])))],
    [orders]
  )
  const markets = useQueries({
    queries: netuids.map((netuid) => ({
      queryKey: ["orderOutlook", client.endpoint, signer, netuid],
      queryFn: () =>
        withTimeout(
          readMarket({
            own: () => offersOf(client, signer),
            book: () => orderBook(client, netuid),
            last: () => lastPrice(client, netuid),
          })
        ),
      retry: false,
      // always read for this request, never left over from another one
      gcTime: 0,
      refetchInterval: LIVE.own,
    })),
  })

  const isShown = markets.every((m) => !m.isPending)
  useEffect(() => {
    onShown?.(isShown)
    return () => onShown?.(false)
  }, [isShown, onShown])

  if (!orders.length) return null

  return (
    <div className="flex w-full shrink-0 flex-col gap-4" data-testid="order-outlook">
      {orders.map((order, i) => {
        const number = orders.length > 1 ? i + 1 : undefined
        // biome-ignore lint/suspicious/noArrayIndexKey: a batch can hold equal orders
        if (!order) return <UnreadOrder key={i} number={number} />
        const market = markets[netuids.indexOf(order.netuid)]
        return (
          <OneOrder
            // biome-ignore lint/suspicious/noArrayIndexKey: a batch can hold equal orders
            key={i}
            order={order}
            number={number}
            isReading={market.isPending}
            // an answer from before the last read failed isn't what the book is now
            outlook={market.isError || !market.data ? undefined : orderOutlook(order, market.data)}
          />
        )
      })}
      {orders.some((o) => o?.sharesBook) && (
        <Note>
          {t(
            "Several of these orders use the same order book. Each one is estimated as if it were alone, so together they may trade less."
          )}
        </Note>
      )}
    </div>
  )
}

const Note: FC<{ children: string }> = ({ children }) => (
  <p className="w-full px-8 text-body-secondary text-xs leading-paragraph">{children}</p>
)

const OrderTitle: FC<{ number: number | undefined }> = ({ number }) => {
  const { t } = useTranslation()
  if (number === undefined) return null
  return <div className="font-bold text-body text-xs">{t("Order {{number}}", { number })}</div>
}

const UnreadOrder: FC<{ number: number | undefined }> = ({ number }) => {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2">
      <OrderTitle number={number} />
      <SwapWarning>
        {t(
          "This order can't be read, so the wallet can't say how much of it trades and how much waits."
        )}
      </SwapWarning>
    </div>
  )
}

const OneOrder: FC<{
  order: SiteOrder
  number: number | undefined
  isReading: boolean
  outlook: Outlook | undefined
}> = ({ order, number, isReading, outlook }) => {
  const { t } = useTranslation()
  const { data: subnets } = useSubnets()
  const symbol = subnets?.find((s) => s.netuid === order.netuid)?.symbol ?? alphaUnit(order.netuid)
  const unitOf = (side: Side) => (side === "Buy" ? "SILT" : symbol)

  const title = <OrderTitle number={number} />
  if (isReading)
    return (
      <div className="flex flex-col gap-2">
        {title}
        <Skeleton className="text-xs">{t("Reading the order book…")}</Skeleton>
      </div>
    )
  if (!outlook)
    return (
      <div className="flex flex-col gap-2">
        {title}
        <SwapWarning>
          {t(
            "The order book can't be read right now, so the wallet can't say how much of this order trades and how much waits."
          )}
        </SwapWarning>
      </div>
    )

  const { trades, waits, atLeast, manyOffers, pastBest, pastLast, cancels } = outlook
  const values = {
    trades: showAmount(trades),
    waits: showAmount(waits),
    all: showAmount(order.amount),
    unit: unitOf(order.side),
    rate: rateText(symbol, order.price),
  }
  const main = atLeast
    ? t(
        "At least {{trades}} of the {{all}} {{unit}} can trade now. The wallet sees only the nearest prices. What doesn't trade, at most {{waits}} {{unit}}, waits on the order book at {{rate}}.",
        values
      )
    : !waits
      ? t("As the order book is now, all {{all}} {{unit}} of this order can trade at once.", values)
      : !trades
        ? t(
            "As the order book is now, none of this order can trade. All {{all}} {{unit}} waits on the order book at {{rate}}.",
            values
          )
        : t(
            "As the order book is now, {{trades}} of the {{all}} {{unit}} can trade. The other {{waits}} {{unit}} waits on the order book at {{rate}}.",
            values
          )

  return (
    <div className="flex flex-col gap-2">
      {title}
      {waits > 0n && (order.nowOnly || !trades) ? (
        <SwapWarning>
          {main}
          {order.nowOnly &&
            ` ${t("The site probably meant to trade now only, but the chain leaves the rest waiting.")}`}
        </SwapWarning>
      ) : (
        <Note>{main}</Note>
      )}
      {manyOffers && (
        <Note>
          {t("It meets more offers than the chain takes at once, so less than this may trade.")}
        </Note>
      )}
      {pastBest && (
        <SwapWarning>
          {t(
            "This order's price limit is {{percent}} worse than the best price right now ({{rate}}).",
            { percent: percent(pastBest.by), rate: rateText(symbol, pastBest.best) }
          )}
        </SwapWarning>
      )}
      {pastLast && (
        <SwapWarning>
          {t("This order's price limit is {{percent}} worse than the last trade ({{rate}}).", {
            percent: percent(pastLast.by),
            rate: rateText(symbol, pastLast.last),
          })}
        </SwapWarning>
      )}
      <OwnOrdersWarning orders={describeOwnOrders(cancels, symbol, t)} />
    </div>
  )
}
