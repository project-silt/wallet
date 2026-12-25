import type { Balances } from "@talismn/balances"
import type { Token } from "@talismn/chaindata-provider"
import { SendIcon } from "@talismn/icons"
import { Breadcrumb } from "@ui/components/Breadcrumb"
import { NavigateWithQuery } from "@ui/components/NavigateWithQuery"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { DashboardAssetDetails } from "@ui/domains/Portfolio/AssetDetails"
import { BittensorDashboardToolbarButton } from "@ui/domains/Portfolio/AssetDetails/BittensorDashboardToolbarButton"
import { BittensorStakeToolbarButton } from "@ui/domains/Portfolio/AssetDetails/BittensorStakeToolbarButton"
import { BittensorUnstakeToolbarButton } from "@ui/domains/Portfolio/AssetDetails/BittensorUnstakeToolbarButton"
import { DashboardPortfolioHeader } from "@ui/domains/Portfolio/DashboardPortfolioHeader"
import { PortfolioToolbarButton } from "@ui/domains/Portfolio/PortfolioToolbarButton"
import { Statistics } from "@ui/domains/Portfolio/Statistics"
import { useDisplayBalances } from "@ui/domains/Portfolio/useDisplayBalances"
import { usePortfolioNavigation } from "@ui/domains/Portfolio/usePortfolioNavigation"
import {
  type BalanceSummary,
  useTokenBalancesSummary,
} from "@ui/domains/Portfolio/useTokenBalancesSummary"
import { useNavigateWithQuery } from "@ui/hooks/useNavigateWithQuery"
import { useSendFundsPopup } from "@ui/hooks/useSendFundsPopup"
import { usePortfolioBalances } from "@ui/state/portfolio"
import { sharedDecimals } from "@ui/util/formatBalance"
import { t } from "i18next"
import { type FC, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router-dom"

const HeaderRow: FC<{
  token: Token | undefined
  summary: BalanceSummary
}> = ({ token, summary }) => {
  const { t } = useTranslation()
  const canHaveLockedState = Boolean(token?.networkId)

  if (summary.totalTokens.isZero()) return null

  const fixed = sharedDecimals([summary.totalTokens, summary.lockedTokens, summary.availableTokens])

  return (
    <div className="rounded bg-grey-850 py-8 text-left text-base text-body-secondary">
      <div className="grid grid-cols-[40%_30%_30%]">
        <Statistics
          className="h-auto w-auto px-8 py-0"
          title={t("Total value")}
          tokens={summary.totalTokens}
          fiat={summary.totalFiat}
          token={token}
          showTokens
          fixed={fixed}
          align="left"
        />
        {canHaveLockedState ? (
          <>
            <Statistics
              className="h-auto w-auto items-end px-8 py-0"
              title={t("Locked")}
              tokens={summary.lockedTokens}
              fiat={summary.lockedFiat}
              token={token}
              locked
              showTokens
              fixed={fixed}
              align="right"
            />
            <Statistics
              className="h-auto w-auto items-end px-8 py-0"
              title={t("Available")}
              tokens={summary.availableTokens}
              fiat={summary.availableFiat}
              token={token}
              showTokens
              fixed={fixed}
              align="right"
            />
          </>
        ) : (
          <>
            <div></div>
            <div></div>
          </>
        )}
      </div>
    </div>
  )
}

const SendFundsButton: FC<{ symbol: string }> = ({ symbol }) => {
  const { selectedAccount: account } = usePortfolioNavigation()

  // don't set the token id here because it could be one of many
  const { canSendFunds, cannotSendFundsReason, openSendFundsPopup } = useSendFundsPopup(
    account,
    undefined,
    symbol
  )

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <PortfolioToolbarButton onClick={openSendFundsPopup} disabled={!canSendFunds}>
          <SendIcon />
        </PortfolioToolbarButton>
      </TooltipTrigger>
      <TooltipContent>
        {canSendFunds ? t("Send {{symbol}}", { symbol }) : cannotSendFundsReason}
      </TooltipContent>
    </Tooltip>
  )
}

const TokenBreadcrumb: FC<{
  symbol: string
  balances: Balances
}> = ({ symbol, balances }) => {
  const { t } = useTranslation()

  const navigate = useNavigateWithQuery()

  const items = useMemo(() => {
    return [
      {
        label: t("All tokens"),
        onClick: () => navigate("/portfolio/tokens"),
      },
      {
        label: <div className="font-bold text-body">{symbol}</div>,
        onClick: undefined,
      },
    ]
  }, [t, symbol, navigate])

  return (
    <div className="flex h-20 items-center justify-between">
      <div className="grow">
        <Breadcrumb items={items} />
      </div>
      <div className="flex h-20 items-center gap-2">
        <BittensorStakeToolbarButton balances={balances} />
        <BittensorUnstakeToolbarButton balances={balances} />
        <SendFundsButton symbol={symbol} />
        <BittensorDashboardToolbarButton balances={balances} />
      </div>
    </div>
  )
}

const usePortfolioAsset = () => {
  const { symbol } = useParams()
  const { allBalances } = usePortfolioBalances()

  const balances = useMemo(
    // TODO: Move the association between a token on multiple chains into the backend / subsquid.
    // We will eventually need to handle the scenario where two tokens with the same symbol are not the same token.
    () => allBalances.find((b) => b.token?.symbol === symbol),
    [allBalances, symbol]
  )

  const { token, rate, summary } = useTokenBalancesSummary(balances)
  const balancesToDisplay = useDisplayBalances(balances)

  return { symbol, token, rate, balances, balancesToDisplay, summary }
}

export const PortfolioAsset = () => {
  const { symbol, token, balancesToDisplay, summary } = usePortfolioAsset()

  if (!symbol) return <NavigateWithQuery url="/portfolio" />

  return (
    <>
      <TokenBreadcrumb symbol={symbol} balances={balancesToDisplay} />
      <HeaderRow token={token} summary={summary} />
      <DashboardAssetDetails balances={balancesToDisplay} symbol={symbol} />
    </>
  )
}

export const PortfolioAssetHeader = () => <DashboardPortfolioHeader />
