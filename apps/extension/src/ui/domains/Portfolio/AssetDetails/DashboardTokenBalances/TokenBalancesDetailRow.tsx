import { AssetBalanceCellValue } from "@ui/domains/Portfolio/AssetBalanceCellValue"
import type { BalancesStatus } from "@ui/hooks/useBalancesStatus"
import { cn } from "@ui/util/cn"
import type { ReactNode } from "react"

import type { BalanceDetailRow } from "../useTokenBalances"
import { AssetState } from "./AssetState"

export const TokenBalancesDetailRow = ({
  row,
  isLastRow,
  status,
  symbol,
  fixed,
  extra,
}: {
  row: BalanceDetailRow
  isLastRow?: boolean
  status: BalancesStatus
  symbol: string
  fixed?: number
  /** under the amount, e.g. what a staked row earns a day */
  extra?: ReactNode
}) => {
  return (
    <div
      key={row.key}
      className={cn(
        "grid grid-cols-[40%_30%_30%] items-center bg-grey-850",
        isLastRow && "rounded-b"
      )}
    >
      <div>
        <AssetState
          title={row.title}
          description={row.description}
          render
          address={row.address}
          isLoading={row.isLoading}
          locked={row.locked}
        />
      </div>
      {!row.locked && <div></div>}
      <div>
        <AssetBalanceCellValue
          render
          tokens={row.tokens}
          fiat={row.fiat}
          symbol={symbol}
          fixed={fixed}
          locked={row.locked}
          balancesStatus={status}
          extra={extra}
          className={cn(
            (status.status === "fetching" || row.isLoading) && "animate-pulse transition-opacity"
          )}
        />
      </div>
    </div>
  )
}
