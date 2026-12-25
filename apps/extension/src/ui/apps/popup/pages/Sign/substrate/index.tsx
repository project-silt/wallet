import type { KnownRequestIdOnly } from "@core/libs/requests/types"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { PolkadotSigningRequestProvider } from "@ui/domains/Sign/SignRequestContext"
import { wasSent } from "@ui/silt/sentRequests"
import { dappRequestId, useRequest } from "@ui/state/requests"
import { Suspense, useEffect, useState } from "react"
import { useParams } from "react-router-dom"

import { useNextRequest } from "../../useNextRequest"
import { SignPopupShimmer } from "../SignPopupShimmer"
import { PolkadotSignTransactionRequest } from "./Transaction"

const SignRequest = ({ id }: KnownRequestIdOnly<"substrate-sign">) => {
  const request = useRequest(id)
  // It leaves the queue once it is answered, but its result stays on screen.
  const [signingRequest] = useState(() => (wasSent(dappRequestId(id)) ? undefined : request))
  const onDone = useNextRequest(id)

  useEffect(() => {
    if (!signingRequest) onDone()
  }, [signingRequest, onDone])

  if (!signingRequest) return null

  return (
    <Suspense
      fallback={
        <>
          <SignPopupShimmer />
          <SuspenseTracker name="SubstrateSignRequest" />
        </>
      }
    >
      <PolkadotSigningRequestProvider signingRequest={signingRequest} onDone={onDone}>
        <PolkadotSignTransactionRequest />
      </PolkadotSigningRequestProvider>
    </Suspense>
  )
}

export const SubstrateSignRequest = () => {
  const { id } = useParams() as KnownRequestIdOnly<"substrate-sign">
  return <SignRequest key={id} id={id} />
}
