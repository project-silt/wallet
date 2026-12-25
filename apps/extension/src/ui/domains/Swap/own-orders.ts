// SPDX-License-Identifier: GPL-3.0-or-later
import type { Offer, Price } from "@ui/silt/chain/reads"
import { formatPrice, rateText, showAmount } from "@ui/silt/chain/units"
import type { TFunction } from "i18next"

export type OwnOrders = {
  text: string
  /** every order it is about, one line each */
  list: string[]
}

const value = ({ n, d }: Price) => n / d

/**
 * What to say about the user's own orders on the other side: the chain cancels those a new order
 * reaches. It isn't certain, because the order may be filled before it gets there.
 */
export function describeOwnOrders(
  offers: Offer[],
  symbol: string,
  t: TFunction
): OwnOrders | undefined {
  if (!offers.length) return undefined
  const line = (o: Offer) => ({
    id: String(o.id),
    amount: showAmount(o.amount),
    unit: o.side === "Buy" ? "SILT" : symbol,
    rate: rateText(symbol, o.price),
  })
  const list = offers.map((o) => t("#{{id}}: {{amount}} {{unit}} at {{rate}}", line(o)))
  const isBuy = offers[0].side === "Buy"
  if (offers.length === 1)
    return {
      list,
      text: isBuy
        ? t(
            "This can't trade with your own orders. If it reaches your buy order #{{id}} ({{amount}} {{unit}} at {{rate}}), the chain cancels that order. Its amount and deposit come back to you.",
            line(offers[0])
          )
        : t(
            "This can't trade with your own orders. If it reaches your sell order #{{id}} ({{amount}} {{unit}} at {{rate}}), the chain cancels that order. Its amount and deposit come back to you.",
            line(offers[0])
          ),
    }
  const byPrice = [...offers].sort((a, b) => value(a.price) - value(b.price))
  const range = {
    number: offers.length,
    low: formatPrice(byPrice[0].price),
    high: formatPrice(byPrice[byPrice.length - 1].price),
    symbol,
  }
  return {
    list,
    text: isBuy
      ? t(
          "This can't trade with your own orders. It may reach {{number}} of your buy orders (1 {{symbol}} = {{low}} to {{high}} SILT). The chain cancels the ones it reaches. Their amounts and deposits come back to you.",
          range
        )
      : t(
          "This can't trade with your own orders. It may reach {{number}} of your sell orders (1 {{symbol}} = {{low}} to {{high}} SILT). The chain cancels the ones it reaches. Their amounts and deposits come back to you.",
          range
        ),
  }
}
