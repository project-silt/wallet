// SPDX-License-Identifier: GPL-3.0-or-later
// What the user is told about an order's price, in 4.1's words, and about what can't trade now.
import { MAX_SLIP_PERCENT } from "@ui/silt/chain/estimate"
import type { Book, Offer, Price } from "@ui/silt/chain/reads"
import { rateText, showAmount } from "@ui/silt/chain/units"
import { useCallback } from "react"
import { useTranslation } from "react-i18next"
import { describeOwnOrders } from "../own-orders"
import { type OrderCheck, percent, type Side } from "../swap-order"

type Input = {
  side: Side
  symbol: string
  isLimit: boolean
  anyPrice: boolean
  amount: bigint | null
  book: Book | undefined
  own: Offer[] | undefined
  last: Price | null | undefined
  check: OrderCheck
  /** the book isn't the one the user saw on the form any more */
  changed?: boolean
}

export const useSwapWarnings = () => {
  const { t } = useTranslation()

  return useCallback(
    ({ side, symbol, isLimit, anyPrice, amount, book, own, last, check, changed }: Input) => {
      const { now, behind, far, capped, stays, cancels, outlook, orderPrice } = check
      const ownOrders = describeOwnOrders(cancels, symbol, t)
      if (!amount || !book || !own)
        return { details: [], warnings: [], confirmWarnings: [], ownOrders: undefined, versus: "–" }
      const unit = side === "Buy" ? "SILT" : symbol
      // An order at the user's own price trades at once with every offer up to it (audit WB-7).
      if (isLimit) {
        const values = {
          trades: showAmount(outlook?.trades ?? 0n),
          waits: showAmount(outlook?.waits ?? 0n),
          unit,
          rate: rateText(symbol, orderPrice),
        }
        const fills = !outlook?.trades
          ? undefined
          : outlook.atLeast
            ? t("At least {{trades}} {{unit}} of this order can trade at once.", values)
            : outlook.waits
              ? t(
                  "{{trades}} {{unit}} of this order can trade at once. The other {{waits}} {{unit}} waits at {{rate}}.",
                  values
                )
              : t("All of this order can trade at once.")
        const past = outlook?.pastBest
          ? t("Your price is {{percent}} worse than the best price right now ({{rate}}).", {
              percent: percent(outlook.pastBest.by),
              rate: rateText(symbol, outlook.pastBest.best),
            })
          : outlook?.pastLast
            ? t("Your price is {{percent}} worse than the last trade ({{rate}}).", {
                percent: percent(outlook.pastLast.by),
                rate: rateText(symbol, outlook.pastLast.last),
              })
            : undefined
        const list = [past, fills].filter((s): s is string => !!s)
        return {
          details: [],
          warnings: past || !fills ? [] : [fills],
          priceWarning: past && list.join(" "),
          confirmWarnings: list,
          ownOrders,
          versus: "–",
        }
      }

      const versus =
        last === null
          ? t("no trades yet to compare with")
          : behind === undefined
            ? "–"
            : Math.abs(behind) < 0.0005
              ? t("the same")
              : behind > 0
                ? t("{{percent}} worse", { percent: percent(behind) })
                : t("{{percent}} better", { percent: percent(-behind) })

      const amounts = {
        amount: showAmount(now?.used ?? 0n),
        typed: showAmount(amount),
        stays: showAmount(stays),
        unit,
        max: MAX_SLIP_PERCENT,
      }
      const partial = !now?.used
        ? side === "Buy"
          ? t("Nobody else is selling {{symbol}} right now. You can set your own price instead.", {
              symbol,
            })
          : t("Nobody else is buying {{symbol}} right now. You can set your own price instead.", {
              symbol,
            })
        : !stays
          ? undefined
          : capped
            ? t(
                "Only {{amount}} of your {{typed}} {{unit}} can trade now within {{max}}% of the best price. The other {{stays}} stay in your account.",
                amounts
              )
            : t(
                "Only {{amount}} of your {{typed}} {{unit}} can trade now. The other {{stays}} stay in your account.",
                amounts
              )
      const farText =
        far && behind !== undefined
          ? t("This price is {{percent}} worse than the last trade ({{rate}}).", {
              percent: percent(behind),
              rate: rateText(symbol, last),
            })
          : undefined
      const chosen =
        far && behind !== undefined
          ? t(
              "You chose to trade at any price. On average this is {{percent}} worse than the last trade.",
              { percent: percent(behind) }
            )
          : anyPrice && now && now.impact > MAX_SLIP_PERCENT / 100
            ? t(
                "You chose to trade at any price. On average this is {{percent}} worse than the best price right now.",
                { percent: percent(now.impact) }
              )
            : undefined
      // The transaction's own note says that a leftover waits; here is how bad its price can be.
      const worst =
        anyPrice && now
          ? t(
              "If others trade first, what is left over waits at {{rate}}. That is the worst price it could trade at.",
              { rate: rateText(symbol, now.limit) }
            )
          : undefined
      const news = changed
        ? t("The order book changed just now. These are the new amounts.")
        : undefined

      const details: [string, string][] = now
        ? [
            [
              t("Price impact"),
              percent(now.impact) === percent(0)
                ? t("none")
                : t("{{percent}} worse than the best price", { percent: percent(now.impact) }),
            ],
            [t("Against the last trade"), versus],
          ]
        : []
      const texts = (...list: (string | undefined)[]) => list.filter((s): s is string => !!s)
      return {
        versus,
        details,
        warnings: texts(partial),
        /** goes with the box to accept it, by the button */
        priceWarning: farText,
        confirmWarnings: texts(news, chosen, partial, worst),
        ownOrders,
      }
    },
    [t]
  )
}
