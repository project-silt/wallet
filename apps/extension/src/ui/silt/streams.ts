// SPDX-License-Identifier: GPL-3.0-or-later
// The chain reads behind src/ui/state: which network is in use, a checked connection to it, and
// values polled from it. Everything comes from src/ui/silt/chain, which the hooks use too.
import type { Loadable } from "@talismn/util"
import {
  type BehaviorSubject,
  catchError,
  concat,
  defer,
  distinctUntilChanged,
  exhaustMap,
  filter,
  finalize,
  from,
  fromEvent,
  map,
  merge,
  Observable,
  of,
  Subject,
  shareReplay,
  switchMap,
  timer,
} from "rxjs"
import type { SiltClient } from "./chain/client"
import { getClient } from "./hooks"
import { LIVE, RETRY_DELAYS, same } from "./live"
import { MAINNET_KEY, NETWORK_KEY, type Network, readNetwork } from "./settings"

/** How often to try again after a failure. */
const RETRY = 10_000

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** The network in use, each time the choice changes. */
export const siltNetwork$ = new Observable<Network>((subscriber) => {
  const load = () =>
    readNetwork().then(
      (n) => subscriber.next(n),
      (e) => subscriber.error(e)
    )
  load()
  const onChange = (changes: Record<string, unknown>, area: string) => {
    if (area === "local" && (NETWORK_KEY in changes || MAINNET_KEY in changes)) load()
  }
  chrome.storage.onChanged.addListener(onChange)
  return () => chrome.storage.onChanged.removeListener(onChange)
}).pipe(
  distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
  shareReplay({ bufferSize: 1, refCount: true })
)

export type SiltConnection = { network: Network; client: SiltClient; genesis: `0x${string}` }

/** A connection to the network in use that passed the genesis check. Retried while it fails. */
export const siltConnection$: Observable<Loadable<SiltConnection>> = siltNetwork$.pipe(
  switchMap((network) =>
    concat(
      of<Loadable<SiltConnection>>({ status: "loading" }),
      new Observable<Loadable<SiltConnection>>((subscriber) => {
        let timeout: ReturnType<typeof setTimeout> | undefined
        let live = true
        const connect = () =>
          getClient(network)
            .then(async (client) => ({ network, client, genesis: await client.genesisHash() }))
            .then(
              (data) => live && subscriber.next({ status: "success", data }),
              (e) => {
                if (!live) return
                subscriber.next({ status: "error", error: { name: "Silt", message: message(e) } })
                timeout = setTimeout(connect, RETRY)
              }
            )
        connect()
        return () => {
          live = false
          clearTimeout(timeout)
        }
      })
    )
  ),
  shareReplay({ bufferSize: 1, refCount: true })
)

/** "Try again": every live read reads once more now. */
const retryNow$ = new Subject<void>()
export const retryReads = () => retryNow$.next()

const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden"
/** A page coming back to the front reads again at once. */
const shown$: Observable<unknown> =
  typeof document === "undefined"
    ? new Subject<void>()
    : fromEvent(document, "visibilitychange").pipe(filter(() => !hidden()))
const ticks = (every: number): Observable<unknown> =>
  merge(timer(0, every).pipe(filter((n) => n === 0 || !hidden())), retryNow$, shown$)

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** One read with siltapp's tries: again after 2 s, then after 5 s, before it counts as failed. */
export async function readWithRetry<T>(
  read: () => Promise<T>,
  delays: readonly number[] = RETRY_DELAYS
): Promise<T> {
  let error: unknown
  for (let i = 0; i <= delays.length; i++) {
    try {
      return await read()
    } catch (e) {
      error = e
      if (i < delays.length) await sleep(delays[i])
    }
  }
  throw error
}

const sameState = <T>(a: Loadable<T>, b: Loadable<T>) =>
  a.status === b.status && a.data === b.data && a.error?.message === b.error?.message

/**
 * Read something now and then (LIVE: the account's own numbers every 6 s, figures every 30 s, slow
 * ones every minute), skipped while the page is hidden. A failed read is tried twice more before
 * it counts; while it fails the last value stays in `data` and the status is "error", so a screen
 * can tell an old value from a live one. A read that brings the same numbers gives the same
 * object, and nothing is sent on, so nothing redraws. `busy` is true while a read runs.
 */
export const pollChain = <T>(
  read: (c: SiltConnection) => Promise<T>,
  every: number = LIVE.own,
  busy?: BehaviorSubject<boolean>
): Observable<Loadable<T>> =>
  siltConnection$.pipe(
    switchMap((connection): Observable<Loadable<T>> => {
      if (connection.status !== "success")
        return of(
          connection.status === "error"
            ? { status: "error", error: connection.error }
            : { status: "loading" }
        )
      let last: T | undefined
      return concat(
        of<Loadable<T>>({ status: "loading" }),
        ticks(every).pipe(
          exhaustMap(() =>
            defer(() => {
              busy?.next(true)
              return from(readWithRetry(() => read(connection.data)))
            }).pipe(
              map((data): Loadable<T> => {
                if (last === undefined || !same(last, data)) last = data
                return { status: "success", data: last }
              }),
              catchError((e) =>
                of<Loadable<T>>({
                  status: "error",
                  data: last,
                  error: { name: "Silt", message: message(e) },
                })
              ),
              finalize(() => busy?.next(false))
            )
          ),
          distinctUntilChanged(sameState)
        )
      )
    })
  )
