import type { SubmitRequest } from "@common/siltDapp"
import type { Account } from "@talismn/keyring"

import type { BaseRequest, BaseRequestId } from "../../types/base"

export const SIGNING_TYPES = { SUBSTRATE_SIGN: "substrate-sign" } as const

export type SigningRequestID<T extends keyof SigningRequests> = BaseRequestId<T>

/** A transaction a site asks to have signed (src/core/domains/dapp). */
export interface SubstrateSigningRequest extends BaseRequest<"substrate-sign"> {
  id: SigningRequestID<"substrate-sign">
  url: string
  request: SubmitRequest
  /** undefined: it was removed from the wallet after the site asked */
  account?: Account
}

export type SigningRequests = { "substrate-sign": SubstrateSigningRequest }

export type AnySigningRequest = SubstrateSigningRequest
