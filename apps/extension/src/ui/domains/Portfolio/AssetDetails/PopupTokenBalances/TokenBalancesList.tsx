import type { Balances } from "@talismn/balances"
import type { TokenId } from "@talismn/chaindata-provider"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { SubnetTokenName } from "@ui/domains/Asset/TokenDisplaySymbol"
import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import { NetworkLogo } from "@ui/domains/Networks/NetworkLogo"
import { NetworkName } from "@ui/domains/Networks/NetworkName"
import { BondButton } from "@ui/domains/Staking/Bond/BondButton"
import { isSilt } from "@ui/silt/tokens"
import { useToken } from "@ui/state/chaindata"
import { cn } from "@ui/util/cn"
import { type ReactNode, Suspense } from "react"

import { BittensorUnstakeButton } from "../BittensorUnstakeButton"
import { CopyAddressButton } from "../CopyAddressIconButton"
import { BittensorValidatorName } from "../DashboardTokenBalances/BittensorValidatorName"
import { SendFundsTokenButton } from "../SendFundsTokenIconButton"

type TokenBalancesListProps = {
  tokenId: TokenId
  balances: Balances
  detailRowsLength: number
  chainOrNetworkId: string
  children: ReactNode
}

export const TokenBalancesList = ({
  tokenId,
  balances,
  detailRowsLength,
  chainOrNetworkId,
  children,
}: TokenBalancesListProps) => {
  const token = useToken(tokenId)

  if (!token) return null

  return (
    <div className={cn("text-body-secondary text-sm")}>
      <div
        className={cn(
          "flex w-full items-center gap-4 overflow-hidden border-transparent bg-grey-800 px-7 py-6",
          detailRowsLength ? "rounded-t-sm" : "rounded"
        )}
      >
        <div className="text-xl">
          <TokenLogo tokenId={tokenId} />
        </div>
        <div className="flex grow flex-col justify-center gap-2 overflow-hidden">
          <div className="flex grow items-center gap-3">
            <div className="truncate font-bold text-body">
              {/* SILT's own name is the network's, which stands below it */}
              <SubnetTokenName
                name={isSilt(token.id) ? token.symbol : (token.name ?? token.symbol)}
              />
            </div>
            <div className="flex items-center">
              <CopyAddressButton networkId={chainOrNetworkId} />
              <BittensorUnstakeButton balances={balances} />
              <Suspense fallback={<SuspenseTracker name="ChainTokenBalances.Buttons" />}>
                <SendFundsTokenButton tokenId={tokenId} shouldClose />
              </Suspense>
            </div>
          </div>
          <div className="flex w-full items-center gap-2 overflow-hidden">
            <NetworkLogo networkId={chainOrNetworkId} />
            <span className="flex min-w-0 whitespace-pre">
              <span className="shrink-0">
                <NetworkName networkId={chainOrNetworkId} />
              </span>
              {token.type === "substrate-dtao" && (
                <BittensorValidatorName
                  hotkey={token.hotkey}
                  prefix=" | "
                  className="text-body-secondary text-sm"
                />
              )}
            </span>
          </div>
        </div>
        <div className="size-9.5 shrink-0 empty:hidden">
          <Suspense fallback={<SuspenseTracker name="StakeButton" />}>
            <BondButton balances={balances} />
          </Suspense>
        </div>
      </div>
      {children}
    </div>
  )
}
