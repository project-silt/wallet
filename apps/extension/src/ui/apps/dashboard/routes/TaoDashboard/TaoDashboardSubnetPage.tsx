import { isTokenSubDTao, subDTaoTokenId } from "@talismn/chaindata-provider"
import { useCombinedSubnetData } from "@ui/domains/Staking/hooks/bittensor/dTao/useCombinedSubnetData"
import { TaoDashboardSubnetTradingUI } from "@ui/domains/TaoDashboard/subnet/TaoDashboardSubnetTradingUI"
import { BITTENSOR_NETWORK_ID } from "@ui/domains/TaoDashboard/subnets/constants"
import { useTokensMap } from "@ui/state/chaindata"
import { useMemo, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Navigate, useParams } from "react-router-dom"

export const TaoDashboardSubnetPage = () => {
  const { netuid } = useParams()

  const { t } = useTranslation()
  const tokens = useTokensMap()
  const { subnetData, isListLoading, isListError } = useCombinedSubnetData(BITTENSOR_NETWORK_ID)

  // check that a token exists for this subnet
  const found = useMemo(() => {
    const parsedNetuid = Number(netuid)
    if (!Number.isInteger(parsedNetuid) || parsedNetuid < 0) return null

    const tokenId = subDTaoTokenId(BITTENSOR_NETWORK_ID, parsedNetuid)
    const token = tokens[tokenId]
    return isTokenSubDTao(token) ? token : null
  }, [netuid, tokens])

  // On another network this token is gone. The page stays all the same: it starts over by itself
  // (SiltNetworkGate), unless an order is being reviewed or sent here, which has to say so (MC-1).
  const seen = useRef(found)
  if (found) seen.current = found
  const last = seen.current
  const token =
    found ??
    (last?.netuid === Number(netuid) && last.networkId !== BITTENSOR_NETWORK_ID ? last : null)

  // the tokens are read from the chain: one is missing only once the subnets are known
  if (!token && isListError)
    return (
      <div className="p-12 text-center text-alert-warn">
        {t("The subnets couldn't be read. Trying again.")}
      </div>
    )
  if (!token && (isListLoading || subnetData.some((s) => s.netuid === Number(netuid))))
    return (
      <div className="animate-pulse p-12 text-center text-body-secondary">
        {t("Reading the subnets")}
      </div>
    )
  if (!token) return <Navigate to="/bittensor/subnets" replace />

  return <TaoDashboardSubnetTradingUI netuid={token.netuid} />
}
