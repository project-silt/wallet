import { wasSent } from "@ui/silt/sentRequests"
import { dappRequestId, useRequests } from "@ui/state/requests"
import { useEffect } from "react"
import { Navigate } from "react-router-dom"

/** The background opens the popup here when a site asks for something: go to the oldest request. */
export const DappRedirect = () => {
  const request = useRequests().find((r) => !wasSent(dappRequestId(r.id)))

  useEffect(() => {
    if (!request) window.close()
  }, [request])

  return request ? <Navigate to={`/${request.type}/${request.id}`} replace /> : null
}
