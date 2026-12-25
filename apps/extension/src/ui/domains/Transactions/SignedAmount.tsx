import type { TokenId } from "@talismn/chaindata-provider"
import { showExact } from "@ui/silt/chain/units"
import { useToken } from "@ui/state/chaindata"
import type { FC } from "react"

/**
 * An amount above a review that is also signed: rounded and marked as in the review itself, so the
 * two never differ (W7, EX-3). Every token on Silt has nine decimals.
 */
export const SignedAmount: FC<{
  tokenId: TokenId | undefined
  planck: bigint | string | undefined
  /** "down" for what comes back to the account */
  round?: "up" | "down"
}> = ({ tokenId, planck, round = "up" }) => {
  const token = useToken(tokenId)
  if (!token || planck === undefined) return null
  return (
    <span>
      {showExact(BigInt(planck), round)} {token.symbol}
    </span>
  )
}
