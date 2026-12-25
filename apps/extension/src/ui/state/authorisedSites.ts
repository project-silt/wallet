import type { AuthorizedSites } from "@core/domains/sitesAuthorised/types"
import { bind } from "@react-rxjs/core"
import { api } from "@ui/api"
import { Observable } from "rxjs"

export const [useAuthorisedSites, authorisedSites$] = bind(
  new Observable<AuthorizedSites>((subscriber) => {
    const unsubscribe = api.dappSitesSubscribe((sites) => {
      subscriber.next(
        Object.fromEntries(
          Object.values(sites).map((s) => [
            s.origin,
            {
              id: s.origin,
              origin: s.name,
              url: s.origin,
              addresses: s.accounts,
              advanced: s.advanced === true,
            },
          ])
        )
      )
    })

    return () => {
      unsubscribe()
    }
  })
)
