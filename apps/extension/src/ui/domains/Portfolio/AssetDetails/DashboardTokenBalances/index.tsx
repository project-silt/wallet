import type { Balances } from "@talismn/balances"
import type { TokenId } from "@talismn/chaindata-provider"

import { HoldingReturn } from "@ui/domains/Staking/shared/HoldingReturn"
import { StakeStatus } from "@ui/domains/Staking/shared/StakeStatus"
import { isSilt } from "@ui/silt/tokens"
import { useHoldingReturns } from "@ui/silt/useHoldingReturns"
import { sharedDecimals } from "@ui/util/formatBalance"
import { useTokenBalances } from "../useTokenBalances"
import { TokenBalancesDetailRow } from "./TokenBalancesDetailRow"
import { TokenBalancesList } from "./TokenBalancesList"

type TokenBalancesParams = {
  balances: Balances
  tokenId: TokenId
}

export const TokenBalances = ({ balances, tokenId }: TokenBalancesParams) => {
  const { network, summary, token, detailRows, status } = useTokenBalances({
    tokenId,
    balances,
  })
  const returns = useHoldingReturns(balances)

  // wait for data to load
  if (!network || !summary || !token || balances.count === 0) return null

  const fixed = sharedDecimals(detailRows.map((row) => row.tokens))
  const stakedReturn = (row: (typeof detailRows)[number]) => {
    if (row.reserveLabel !== "staked" || !row.balance) return undefined
    const value = returns?.byKey.get(row.balance.id)
    // SILT staked: also where it stands, in rounds (Lee, Dec 19)
    const status = isSilt(tokenId) ? <StakeStatus address={row.balance.address} /> : null
    if (!value && !status) return undefined
    return (
      <span className="flex flex-col items-end gap-1">
        {value && <HoldingReturn value={value} symbol={token.symbol} />}
        {status}
      </span>
    )
  }

  return (
    <TokenBalancesList
      tokenId={tokenId}
      token={token}
      balances={balances}
      detailRowsLength={detailRows.length}
      chainOrNetworkId={network.id}
      summary={summary}
      status={status}
      symbol={token.symbol}
      lockedExtra={
        returns?.total ? <HoldingReturn value={returns.total} symbol={token.symbol} /> : undefined
      }
    >
      {detailRows
        .filter((row) => row.tokens.gt(0))
        .map((row, i, rows) => {
          return (
            <TokenBalancesDetailRow
              key={row.key}
              row={row}
              isLastRow={rows.length === i + 1}
              symbol={token.symbol}
              status={status}
              fixed={fixed}
              extra={stakedReturn(row)}
            />
          )
        })}
    </TokenBalancesList>
  )
}
