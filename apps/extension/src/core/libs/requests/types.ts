import type { SigningRequests } from "../../domains/signing/types"
import type { SiteAuthRequest } from "../../domains/sitesAuthorised/types"

export type KnownRequests = SigningRequests & { auth: SiteAuthRequest }

export type KnownRequestTypes = keyof KnownRequests

export type KnownRequestId<T extends KnownRequestTypes> = `${T}.${string}`

export type KnownRequestIdOnly<T extends KnownRequestTypes> = {
  id: KnownRequestId<T>
}

export type KnownRequest<T extends KnownRequestTypes> = KnownRequests[T]

export type ValidRequests = KnownRequest<KnownRequestTypes>
