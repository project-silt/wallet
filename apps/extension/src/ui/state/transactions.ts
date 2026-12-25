import type { WalletTransaction } from "@core/domains/transactions/types"
import { bind } from "@react-rxjs/core"
import { subDTaoTokenId, subNativeTokenId } from "@talismn/chaindata-provider"
import { type IndexedActivity, indexedTransactions, mergeActivity } from "@ui/silt/activity"
import {
  ACTIVITY_KEY,
  type ActivityEntry,
  type ActivityStatus,
  activityStatus,
  readActivity,
  readSent,
} from "@ui/silt/settings"
import { siltConnection$ } from "@ui/silt/streams"
import { isOver } from "@ui/silt/submit"
import {
  combineLatest,
  distinctUntilChanged,
  EMPTY,
  exhaustMap,
  ignoreElements,
  map,
  merge,
  Observable,
  of,
  shareReplay,
  startWith,
  switchMap,
  timer,
} from "rxjs"

import { getAccountsByCategory$ } from "./accounts"
import { debugObservable } from "./util/debugObservable"

type Activity = Record<string, ActivityEntry[]>

/** Each result in the list's own states, with what to say when it isn't plainly done. */
const SHOWN: Record<ActivityStatus, Pick<WalletTransaction, "status" | "error">> = {
  pending: { status: "pending" },
  "in-block": { status: "success" },
  failed: { status: "error" },
  unread: {
    status: "unknown",
    error: "It is in a block, but the wallet couldn't read whether it succeeded.",
  },
  expired: { status: "error", error: "It was never included in a block. Nothing was paid." },
  unknown: {
    status: "unknown",
    error: "The wallet couldn't look up the result. Check its hash in an explorer.",
  },
}

const activity$ = new Observable<Activity>((subscriber) => {
  const load = () =>
    chrome.storage.local.get(ACTIVITY_KEY).then(
      (s) => subscriber.next((s[ACTIVITY_KEY] ?? {}) as Activity),
      (e) => subscriber.error(e)
    )
  load()
  const onChange = (changes: Record<string, unknown>, area: string) => {
    if (area === "local" && ACTIVITY_KEY in changes) load()
  }
  chrome.storage.onChanged.addListener(onChange)
  return () => chrome.storage.onChanged.removeListener(onChange)
})

const LOOK_UP = 6_000

/**
 * Looks up what became of the ones still pending, while something shows the list. Their result is
 * then in storage, and the list with it.
 */
const lookUpPending$ = siltConnection$.pipe(
  switchMap(({ data }) =>
    data
      ? timer(0, LOOK_UP).pipe(
          exhaustMap(async () => {
            const { [ACTIVITY_KEY]: all = {} } = await chrome.storage.local.get(ACTIVITY_KEY)
            for (const account of Object.keys(all as Activity)) {
              const entries = await readActivity(account)
              if (!entries.some((e) => activityStatus(e) === "pending")) continue
              const sent = await readSent(data.genesis, account)
              if (sent) await isOver(data.client, sent).catch(() => false)
            }
          })
        )
      : EMPTY
  ),
  ignoreElements()
)

/**
 * Transactions this wallet sent on the network in use, newest first, from the log the submit path
 * keeps (src/ui/silt/submit.ts). Nothing is listed until the chain is identified.
 */
const local$ = merge(combineLatest([activity$, siltConnection$]), lookUpPending$).pipe(
  map(([activity, connection]): WalletTransaction[] =>
    Object.entries(activity)
      .flatMap(([account, entries]) =>
        entries
          .filter((e) => connection.data && e.genesis === connection.data.genesis)
          .map(
            (e): WalletTransaction => ({
              id: e.hash,
              platform: "polkadot",
              networkId: connection.data!.network.id,
              account,
              hash: e.hash as `0x${string}`,
              confirmed: activityStatus(e) !== "pending",
              label: e.title,
              timestamp: e.at,
              blockNumber: e.blockNumber?.toString(),
              fee: e.fee,
              ...(e.transfer && {
                txInfo: {
                  type: "transfer",
                  tokenId:
                    e.transfer.netuid === undefined
                      ? subNativeTokenId(connection.data!.network.id)
                      : subDTaoTokenId(connection.data!.network.id, e.transfer.netuid),
                  value: e.transfer.value,
                  to: e.transfer.to,
                },
              }),
              ...SHOWN[activityStatus(e)],
              ...(e.error && { error: e.error }),
            })
          )
      )
      .sort((a, b) => b.timestamp - a.timestamp)
  ),
  debugObservable("transactions$"),
  shareReplay({ bufferSize: 1, refCount: true })
)

const READ_INDEXER = 20_000

/** Activity lists owned and watch-only accounts: everything in the wallet but contacts. */
export const ACTIVITY_ACCOUNTS = "all-except-contacts" as const

/**
 * What siltapp's indexer recorded for each account in this wallet, watched ones included, while
 * something shows Activity. Each account's public address is sent to the indexer (see
 * PRIVACY.md). Only an indexer that follows the very chain the wallet is connected to is read; an
 * account the indexer can't answer for keeps what was last read.
 */
const indexed$: Observable<WalletTransaction[]> = combineLatest([
  siltConnection$,
  getAccountsByCategory$(ACTIVITY_ACCOUNTS).pipe(
    map((accounts) => accounts.map((a) => a.address).sort()),
    distinctUntilChanged((a, b) => a.join() === b.join())
  ),
]).pipe(
  switchMap(([{ data }, accounts]) => {
    const indexer = data?.network.indexer
    if (!data || !indexer || !accounts.length) return of([])
    const read = async (path: string) => {
      const res = await fetch(`${indexer}/v1/${path}`, { signal: AbortSignal.timeout(10_000) })
      if (!res.ok) throw new Error(`Siltapp's indexer answered ${res.status}`)
      return res.json()
    }
    const known = new Map<string, WalletTransaction[]>()
    return timer(0, READ_INDEXER).pipe(
      exhaustMap(async () => {
        const status = await read("status").catch(() => null)
        if (status?.genesis !== data.genesis) return [] // another chain, or not reachable
        await Promise.all(
          accounts.map(async (account) => {
            const rows = await read(`activity/${account}`).catch(() => null)
            if (Array.isArray(rows))
              known.set(
                account,
                indexedTransactions(account, data.network.id, rows as IndexedActivity[])
              )
          })
        )
        return [...known.values()].flat()
      })
    )
  }),
  startWith([]),
  distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b))
)

/**
 * The full Activity of the accounts in this wallet: the indexer's record merged with the wallet's
 * own log (src/ui/silt/activity.ts), newest first.
 */
const [useTransactions] = bind(
  combineLatest([local$, indexed$]).pipe(
    map(([local, indexed]) => mergeActivity(local, indexed)),
    shareReplay({ bufferSize: 1, refCount: true })
  )
)

/** One transaction this wallet sent, from its own log (the indexer isn't asked). */
const [useTransaction, _getTransaction$] = bind((id: string) =>
  local$.pipe(map((txs) => (id ? (txs.find((tx) => tx.id === id) ?? null) : undefined)))
)

export { useTransaction, useTransactions }
