import type { SubDTaoToken } from "@talismn/chaindata-provider"
import { alphaUnit } from "@ui/silt/chain/units"
import type { FC } from "react"

/** The subnet's own ticker. Without one its symbol is "SN2 alpha", and the number stands beside it. */
export const SubnetTicker: FC<{ token: SubDTaoToken }> = ({ token }) =>
  token.symbol === alphaUnit(token.netuid) ? null : (
    <span className="text-primary">{token.symbol}</span>
  )
