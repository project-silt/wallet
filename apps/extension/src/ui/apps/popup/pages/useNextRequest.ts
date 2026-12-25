import { wasSent } from "@ui/silt/sentRequests"
import { dappRequestId, useRequests } from "@ui/state/requests"
import { useCallback } from "react"
import { useNavigate } from "react-router-dom"

/**
 * Leaves an answered request: for the next one waiting, else the window closes. Closing it with
 * others waiting would answer those "rejected".
 */
export const useNextRequest = (id: string) => {
  const requests = useRequests()
  const navigate = useNavigate()
  const next = requests.find((r) => r.id !== id && !wasSent(dappRequestId(r.id)))
  const path = next && `/${next.type}/${next.id}`

  return useCallback(() => {
    if (path) navigate(path, { replace: true })
    else window.close()
  }, [navigate, path])
}
