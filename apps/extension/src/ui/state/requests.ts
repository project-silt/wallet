import type {
  KnownRequest,
  KnownRequestId,
  KnownRequestTypes,
  ValidRequests,
} from "@core/libs/requests/types"
import { bind } from "@react-rxjs/core"
import { api } from "@ui/api"
import { combineLatest, map, Observable } from "rxjs"

import { accounts$ } from "./accounts"
import { debugObservable } from "./util/debugObservable"

// Sites ask through src/core/domains/dapp; these are its waiting requests in Talisman's shape.
export const [useRequests, requests$] = bind(
  combineLatest([
    new Observable<Parameters<Parameters<typeof api.dappRequestsSubscribe>[0]>[0]>((subscriber) =>
      api.dappRequestsSubscribe((requests) => subscriber.next(requests))
    ),
    accounts$,
  ]).pipe(
    map(([requests, accounts]) =>
      requests.map(
        (r): ValidRequests =>
          r.kind === "connect"
            ? {
                type: "auth",
                id: `auth.${r.id}`,
                idStr: r.id,
                request: { origin: r.name },
                url: r.origin,
              }
            : {
                type: "substrate-sign",
                id: `substrate-sign.${r.id}`,
                url: r.origin,
                request: r.request,
                // missing if it was removed since: the request window refuses it and tells the site
                account: accounts.find((a) => a.address === r.request.address),
              }
      )
    ),
    debugObservable("requests$")
  )
)

const [useRequestInner] = bind(<T extends KnownRequestTypes>(id: KnownRequestId<T>) =>
  requests$.pipe(
    map((requests) => requests.find((req) => req.id === id) as KnownRequest<T> | undefined)
  )
)

// just to fix typings
export const useRequest = <T extends KnownRequestTypes>(
  id: KnownRequestId<T>
): KnownRequest<T> | undefined => useRequestInner(id) as KnownRequest<T> | undefined

/** The background's own id of a request: Talisman's ids carry the request type in front. */
export const dappRequestId = (id: string) => id.slice(id.indexOf(".") + 1)
