import type { BaseRequest, BaseRequestId } from "../../types/base"

export const AUTH_PREFIX = "auth"
export type AuthRequestId = BaseRequestId<typeof AUTH_PREFIX>

/** A site asking to connect (src/core/domains/dapp). */
export interface SiteAuthRequest extends BaseRequest<typeof AUTH_PREFIX> {
  id: AuthRequestId
  idStr: string
  request: { origin: string }
  url: string
}

export type AuthRequestAddresses = string[]

export type AuthorizedSiteId = string
export type AuthorizedSiteAddresses = string[]

/** A connected site and the accounts shared with it. */
export type AuthorizedSite = {
  id: AuthorizedSiteId
  addresses: AuthorizedSiteAddresses
  origin: string
  url: string
  /** Connected sites → "Allow developer calls" (4.5.0) */
  advanced?: boolean
}

export type AuthorizedSites = Record<AuthorizedSiteId, AuthorizedSite>

export type ProviderType = "polkadot"
