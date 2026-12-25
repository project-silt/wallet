import { bind } from "@react-rxjs/core"
import { getDTaoTokenRates } from "@talismn/balances"
import { type NetworkId, subNativeTokenId, type TokenId } from "@talismn/chaindata-provider"
import type { TokenRatesList, TokenRatesStorage } from "@talismn/token-rates"
import { scaledPrice } from "@ui/silt/balances"
import { lastPrice } from "@ui/silt/chain/reads"
import { LIVE } from "@ui/silt/live"
import { pollChain, siltNetwork$ } from "@ui/silt/streams"
import { combineLatest, distinctUntilChanged, map, shareReplay, switchMap } from "rxjs"

import { getTokens$, subnets$ } from "./chaindata"
import { debugObservable } from "./util/debugObservable"

/**
 * What a SILT is worth in SILT: the one rate that needs no market. Alpha is priced from the last
 * trade on its order book. The wallet looks up no dollar price, so it never shows one.
 */
const siltRates = (networkId: NetworkId): TokenRatesList => ({
  [subNativeTokenId(networkId)]: { silt: { price: 1 } },
})

/** Last traded price of every subnet, in SILT scaled by 1e9. Never traded: absent. */
export const scaledAlphaPrices$ = subnets$.pipe(
  map((s) => s.data?.list.map((n) => n.netuid).join(",") ?? ""),
  distinctUntilChanged(),
  switchMap((netuids) =>
    pollChain(async ({ client, network }) => {
      const list = netuids ? netuids.split(",").map(Number) : []
      const prices = await Promise.all(list.map((n) => lastPrice(client, n)))
      return {
        networkId: network.id,
        prices: new Map(
          list.flatMap((n, i): [number, bigint][] => {
            const price = scaledPrice(prices[i])
            return price ? [[n, price]] : []
          })
        ),
      }
    }, LIVE.figures)
  ),
  shareReplay({ bufferSize: 1, refCount: true })
)

/** No value for a token whose price isn't known: Talisman's screens then show "-". */
const tokenRates$ = combineLatest([siltNetwork$, scaledAlphaPrices$, getTokens$()]).pipe(
  map(([network, alphaPrices, tokens]): TokenRatesStorage => {
    const tokenRates = siltRates(network.id)
    if (alphaPrices.data?.networkId === network.id)
      for (const token of tokens) {
        if (token.type !== "substrate-dtao") continue
        const price = alphaPrices.data.prices.get(token.netuid)
        const rates = price ? getDTaoTokenRates(token, tokenRates, price) : null
        if (rates) tokenRates[token.id] = rates
      }
    return { tokenRates }
  }),
  debugObservable("tokenRates$"),
  shareReplay(1)
)

export const [useTokenRatesMap, tokenRatesMap$] = bind(
  tokenRates$.pipe(map((tokenRates) => tokenRates.tokenRates))
)

export const [useTokenRates, getTokenRates$] = bind((tokenId: TokenId | null | undefined) =>
  tokenRatesMap$.pipe(map((tokenRatesMap) => (tokenId ? (tokenRatesMap[tokenId] ?? null) : null)))
)
