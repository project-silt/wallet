import type { TokenId } from "@talismn/chaindata-provider"
import { useToken } from "@ui/state/chaindata"
import type { FC } from "react"

/** "ORCA (SN2)": a long name is cut off, the subnet's number never is. */
export const SubnetTokenName: FC<{ name: string }> = ({ name }) => {
  const at = name.search(/ \(SN\d+\)$/)
  if (at < 0) return <>{name}</>
  return (
    <span className="flex min-w-0 max-w-full">
      <span className="truncate">{name.slice(0, at)}</span>
      <span className="shrink-0 whitespace-pre">{name.slice(at)}</span>
    </span>
  )
}

/**
 * To be used when a meaningful symbol is needed for display purposes.
 */
export const TokenDisplaySymbol: FC<{ tokenId: TokenId }> = ({ tokenId }) => {
  const token = useToken(tokenId)

  if (!token) return null

  if (token.type === "substrate-dtao" && token.netuid && token.name)
    return <SubnetTokenName name={token.name} />

  return token.symbol
}
