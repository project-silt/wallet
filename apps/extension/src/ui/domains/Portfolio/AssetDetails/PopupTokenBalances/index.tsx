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

export const PopupTokenBalances = ({ balances, tokenId }: TokenBalancesParams) => {
  const {
    network: chainOrNetwork,
    summary,
    token,
    detailRows,
    status,
  } = useTokenBalances({
    tokenId,
    balances,
  })
  const returns = useHoldingReturns(balances)

  // wait for data to load
  if (!chainOrNetwork || !summary || !token || balances.count === 0) return null

  const fixed = sharedDecimals(detailRows.map((row) => row.tokens))

  return (
    <TokenBalancesList
      tokenId={tokenId}
      balances={balances}
      detailRowsLength={detailRows.length}
      chainOrNetworkId={chainOrNetwork.id}
    >
      {detailRows
        .filter((row) => row.tokens.gt(0))
        .map((row, i, rows) => {
          const { symbol } = token
          const { meta: { dynamicInfo = {} } = {}, title } = row

          const balanceDetailSymbol = title.toLowerCase().includes("subnet")
            ? dynamicInfo?.tokenSymbol
            : symbol
          const earns =
            row.reserveLabel === "staked" && row.balance
              ? returns?.byKey.get(row.balance.id)
              : undefined
          return (
            <TokenBalancesDetailRow
              key={row.key}
              row={row}
              isLastRow={rows.length === i + 1}
              symbol={balanceDetailSymbol}
              status={status}
              fixed={fixed}
              extra={
                earns || (row.reserveLabel === "staked" && row.balance && isSilt(tokenId)) ? (
                  <>
                    {earns && <HoldingReturn value={earns} symbol={symbol} />}
                    {row.reserveLabel === "staked" && row.balance && isSilt(tokenId) && (
                      // SILT staked: also where it stands, in rounds (Lee, Dec 19)
                      <StakeStatus address={row.balance.address} />
                    )}
                  </>
                ) : undefined
              }
            />
          )
        })}
    </TokenBalancesList>
  )
}
