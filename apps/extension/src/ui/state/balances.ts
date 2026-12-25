import { log } from "@common/log"
import { isAccountCompatibleWithNetwork } from "@core/domains/accounts/helpers"
import type { BalanceSubscriptionResponse } from "@core/domains/balances/types"
import { isAccountNotContact } from "@core/domains/keyring/exports"
import { bind } from "@react-rxjs/core"
import { type Address, Balances, type IBalance } from "@talismn/balances"
import type { TokenId } from "@talismn/chaindata-provider"
import type { Loadable } from "@talismn/util"
import { readBalances } from "@ui/silt/balances"
import { emptyAddresses } from "@ui/silt/importedEmpty"
import { LIVE } from "@ui/silt/live"
import { pollChain, retryReads } from "@ui/silt/streams"
import { isEqual } from "lodash-es"
import {
  BehaviorSubject,
  combineLatest,
  distinctUntilChanged,
  firstValueFrom,
  map,
  Observable,
  shareReplay,
  switchMap,
} from "rxjs"

import { type AccountCategory, accounts$, accountsMap$, getAccountsByCategory$ } from "./accounts"
import { getNetworksMapById$, getTokensMap$, registerStakedTokens } from "./chaindata"
import { tokenRatesMap$ } from "./tokenRates"
import { debugObservable } from "./util/debugObservable"

// fetch only active chains but include testnets, testnet data will be filterd out by hooks on render based on user settings
const BALANCES_CHAINDATA_QUERY = { includeTestnets: true, activeOnly: true }

export const [useBalancesHydrate, balancesHydrate$] = bind(
  combineLatest({
    networks: getNetworksMapById$(BALANCES_CHAINDATA_QUERY),
    tokens: getTokensMap$(BALANCES_CHAINDATA_QUERY),
    tokenRates: tokenRatesMap$,
  }).pipe(debugObservable("balancesHydrate$"))
)

export const toBalanceResponse = (state: Loadable<IBalance[]>): BalanceSubscriptionResponse => {
  if (state.data) registerStakedTokens(stakedIds(state.data))
  switch (state.status) {
    case "success":
      return { status: "live", balances: state.data }
    case "error":
      return state.data
        ? {
            status: "live",
            balances: state.data.map((b) => ({ ...b, status: "stale" as const })),
            error: state.error.message,
          }
        : { status: "failed", balances: [], error: state.error.message }
    case "loading":
      return { status: "initialising", balances: [] }
  }
}

const stakedIds = (balances: IBalance[]) =>
  balances.filter((b) => b.tokenId.split(":").length > 3).map((b) => b.tokenId)

/** True while the balances are being read. */
const balancesBusy$ = new BehaviorSubject(false)

const rawBalances$ = accounts$.pipe(
  map((accounts) =>
    accounts
      .filter(isAccountNotContact)
      .map((a) => a.address)
      .sort()
  ),
  distinctUntilChanged(isEqual),
  switchMap((addresses) =>
    pollChain((connection) => readBalances(connection, addresses), LIVE.own, balancesBusy$)
  ),
  map(toBalanceResponse),
  debugObservable("rawBalances$"),
  shareReplay({ bufferSize: 1, refCount: true })
)

export const [useIsBalanceInitializing, isBalanceInitialising$] = bind(
  rawBalances$.pipe(
    map((balances) => balances.status === "initialising"),
    distinctUntilChanged()
  ),
  true
)

/** "initialising" until balances were read once, "failed" while none could be. */
export const [useBalancesReadStatus] = bind(
  rawBalances$.pipe(
    map((balances) => balances.status),
    distinctUntilChanged()
  ),
  "initialising"
)

/** Why the balances couldn't be read, or undefined. Balances on screen are then old or absent. */
export const [useBalancesError] = bind(
  rawBalances$.pipe(
    map((balances) => balances.error),
    distinctUntilChanged()
  ),
  undefined
)

/**
 * For the line under the balances (LiveNote): reading again, or the last read failed while the
 * balances on screen are the last ones read. "Try again" reads at once.
 */
export const [useBalancesLive] = bind(
  combineLatest([
    balancesBusy$.pipe(distinctUntilChanged()),
    rawBalances$.pipe(
      map((b) => b.status === "live" && !!b.error),
      distinctUntilChanged()
    ),
  ]).pipe(
    map(([busy, stale]) => ({ refreshing: busy, stale, retry: retryReads })),
    shareReplay({ bufferSize: 1, refCount: true })
  ),
  { refreshing: false, stale: false, retry: retryReads }
)

/** Accounts the chain just said hold nothing. None while that isn't known. */
export const [useEmptyAddresses] = bind(
  rawBalances$.pipe(map(emptyAddresses), distinctUntilChanged(isEqual)),
  []
)

const allBalances$ = combineLatest([
  getTokensMap$(BALANCES_CHAINDATA_QUERY),
  getNetworksMapById$(BALANCES_CHAINDATA_QUERY),
  accountsMap$,
  rawBalances$.pipe(map((balances) => balances.balances)),
  balancesHydrate$,
]).pipe(
  map(([tokens, networks, accounts, balances, hydrate]) => {
    const validBalances = balances.filter((b) => {
      const token = tokens[b.tokenId]
      const network = networks[b.networkId]
      const account = accounts[b.address]

      if (!token || !network || !account) return false

      return isAccountCompatibleWithNetwork(network, account)
    })
    return new Balances(validBalances, hydrate)
  }),
  shareReplay({ bufferSize: 1, refCount: true })
)

type BalanceQueryParams = {
  address?: Address | null
  tokenId?: TokenId | null
}

const getBalancesByQuery$ = ({ address, tokenId }: BalanceQueryParams) =>
  combineLatest([allBalances$, balancesHydrate$]).pipe(
    map(([allBalances, hydrate]) => {
      const filteredBalances = allBalances.each.filter(
        (b) => (!address || b.address === address) && (!tokenId || b.tokenId === tokenId)
      )
      return new Balances(filteredBalances, hydrate)
    })
  )

const getBalancesByCategory$ = (category: AccountCategory = "all") =>
  combineLatest([allBalances$, getAccountsByCategory$(category)]).pipe(
    map(([allBalances, accounts]) => {
      const accountIds = accounts.map((a) => a.address)
      return new Balances(allBalances.each.filter((b) => accountIds.includes(b.address)))
    })
  )

const [useBalance, _getBalance$] = bind(
  (address: Address | null | undefined, tokenId: TokenId | null | undefined) =>
    getBalancesByQuery$({ address, tokenId }).pipe(map((balances) => balances.each[0] ?? null)),
  null
)

export const [useBalances, getBalances$] = bind(
  (category: AccountCategory = "all") => getBalancesByCategory$(category),
  new Balances([])
)

export const [useBalancesByAddress] = bind(
  (address: Address | null | undefined) => getBalancesByQuery$({ address }),
  new Balances([])
)

// used to force suspense, as useBalances() doesn't
const [_usePreloadBalances, preloadBalances$] = bind(
  new Observable<void>((subscriber) => {
    // Trigger the initial fetch of balances
    firstValueFrom(rawBalances$)
      .catch((error) => {
        log.warn("[balances] preloadBalances$ error", error)
      })
      .finally(() => {
        subscriber.next()
      })
  })
)

export { preloadBalances$, useBalance }
