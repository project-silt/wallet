import type { Balances } from "@talismn/balances"
import type { Token, TokenId } from "@talismn/chaindata-provider"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { SubnetTokenName } from "@ui/domains/Asset/TokenDisplaySymbol"
import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import { NetworkLogo } from "@ui/domains/Networks/NetworkLogo"
import { NetworkName } from "@ui/domains/Networks/NetworkName"
import { AssetBalanceCellValue } from "@ui/domains/Portfolio/AssetBalanceCellValue"
import { BondButton } from "@ui/domains/Staking/Bond/BondButton"
import type { BalancesStatus } from "@ui/hooks/useBalancesStatus"
import { isSilt } from "@ui/silt/tokens"
import { cn } from "@ui/util/cn"
import { sharedDecimals } from "@ui/util/formatBalance"
import { type ReactNode, Suspense } from "react"
import { useTranslation } from "react-i18next"

import type { BalanceSummary } from "../../useTokenBalancesSummary"
import { BittensorUnstakeButton } from "../BittensorUnstakeButton"
import { CopyAddressButton } from "../CopyAddressIconButton"
import { SendFundsTokenButton } from "../SendFundsTokenIconButton"
import { BittensorValidatorName } from "./BittensorValidatorName"

type TokenBalancesListProps = {
  tokenId: TokenId
  token: Token | null
  balances: Balances
  detailRowsLength: number
  chainOrNetworkId: string
  summary: BalanceSummary
  status: BalancesStatus
  children: ReactNode
  symbol: string
  /** under the locked total, e.g. what the staked part earns a day */
  lockedExtra?: ReactNode
}

export const TokenBalancesList = ({
  tokenId,
  token,
  balances,
  detailRowsLength,
  chainOrNetworkId,
  summary,
  status,
  children,
  symbol,
  lockedExtra,
}: TokenBalancesListProps) => {
  const { t } = useTranslation()

  if (!token) return null

  const fixed = sharedDecimals([summary.lockedTokens, summary.availableTokens])

  return (
    <div className="mb-8">
      <div
        className={cn(
          "grid grid-cols-[40%_30%_30%] bg-grey-800",
          detailRowsLength ? "rounded-t" : "rounded"
        )}
      >
        <div className="flex">
          <div className="shrink-0 p-8 pr-6 text-xl max-[1100px]:pr-4! max-[1100px]:pl-4!">
            <TokenLogo tokenId={tokenId} />
          </div>
          <div className="flex min-w-0 flex-col justify-center gap-2 overflow-hidden">
            <div className="flex items-center gap-3">
              <div className="truncate font-bold text-body">
                {/* SILT's own name is the network's, which stands below it */}
                <SubnetTokenName
                  name={isSilt(token.id) ? token.symbol : (token.name ?? token.symbol)}
                />
              </div>
              {/* a narrow window has room for the name only; Receive and the bar above do the same */}
              <div className="flex shrink-0 items-center font-bold text-base text-body max-[1100px]:hidden">
                <CopyAddressButton networkId={chainOrNetworkId} />
                <BittensorUnstakeButton balances={balances} />
                <Suspense fallback={<SuspenseTracker name="ChainTokenBalances.Buttons" />}>
                  <SendFundsTokenButton tokenId={tokenId} />
                </Suspense>
              </div>
            </div>
            <div className="flex w-full items-center gap-2 overflow-hidden">
              <div className="contents max-[1100px]:hidden">
                <NetworkLogo networkId={chainOrNetworkId} />
              </div>
              <span className="flex min-w-0 whitespace-pre text-sm max-[1100px]:text-xs">
                <span className="min-w-0 shrink-[999] truncate">
                  <NetworkName networkId={chainOrNetworkId} />
                </span>
                {token.type === "substrate-dtao" && (
                  <BittensorValidatorName
                    hotkey={token.hotkey}
                    prefix=" | "
                    className="text-body-secondary"
                  />
                )}
              </span>
            </div>
          </div>
          {/* beside its name, not between the numbers */}
          <div className="flex shrink-0 items-center pl-8 max-[1100px]:pl-4 max-[1100px]:[&>button]:size-[26px] max-[1100px]:[&>button]:text-[1rem]">
            <BondButton balances={balances} />
          </div>
        </div>
        <div>
          <AssetBalanceCellValue
            locked
            render={summary.lockedTokens.gt(0)}
            tokens={summary.lockedTokens}
            fiat={summary.lockedFiat}
            symbol={symbol}
            tooltip={t("Total locked balance")}
            fixed={fixed}
            balancesStatus={status}
            extra={lockedExtra}
            className={cn(status.status === "fetching" && "animate-pulse transition-opacity")}
          />
        </div>
        <div className="flex items-center justify-end">
          <AssetBalanceCellValue
            tokens={summary.availableTokens}
            fiat={summary.availableFiat}
            symbol={symbol}
            tooltip={t("Total available balance")}
            fixed={fixed}
            balancesStatus={status}
            className={cn(status.status === "fetching" && "animate-pulse transition-opacity")}
          />
        </div>
      </div>
      {children}
    </div>
  )
}
