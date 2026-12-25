import type { SubDTaoToken, SubNativeToken } from "@talismn/chaindata-provider"
import { DistanceToNow } from "@ui/components/DistanceToNow"
import { Address } from "@ui/domains/Account/Address"
import { TokensAndFiat } from "@ui/domains/Asset/TokensAndFiat"
import { rateText } from "@ui/silt/chain/units"
import { cn } from "@ui/util/cn"
import { type FC, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useSubnetTokens } from "../../hooks/useSubnetTokens"
import { AccountNameOrAddress } from "../../shared/AccountNameOrAddress"
import { type TabConfig, TaoDashboardTabs } from "../../shared/TaoDashboardTabs"
import { TransactionAvatar } from "../../shared/TransactionAvatar"
import { type SubnetTransaction, useSubnetTransactions } from "./useSubnetTransactions"

type Tab = "my" | "all"

const MAX_ITEMS_PER_TAB = 20

export const SubnetTransactions: FC<{
  netuid: number
  className?: string
}> = ({ netuid, className }) => {
  const { t } = useTranslation()
  const [activeTab, setActiveTab] = useState<Tab>("my")

  const tabs = useMemo<TabConfig<Tab>[]>(
    () => [
      { value: "my", label: t("My trades") },
      { value: "all", label: t("All trades") },
    ],
    [t]
  )

  return (
    <div className={cn("flex size-full flex-col overflow-hidden bg-grey-850", className)}>
      <TaoDashboardTabs tabs={tabs} selected={activeTab} onSelect={setActiveTab} />
      <TransactionsList netuid={netuid} activeTab={activeTab} />
    </div>
  )
}

const TransactionsList: FC<{ netuid: number; activeTab: Tab }> = ({ netuid, activeTab }) => {
  const { t } = useTranslation()
  const refScrollContainer = useRef<HTMLDivElement>(null)
  const {
    data: transactions,
    isLoading,
    isError,
  } = useSubnetTransactions(netuid, activeTab === "my", MAX_ITEMS_PER_TAB)
  const { alphaToken, taoToken } = useSubnetTokens(netuid)

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll to top if tab changes
  useEffect(() => {
    if (refScrollContainer.current) refScrollContainer.current.scrollTo({ top: 0 })
  }, [activeTab])

  if (!alphaToken || !taoToken) return null

  return (
    // a narrow column scrolls sideways rather than cutting a trade's amounts
    <div ref={refScrollContainer} className="scroll-thin flex grow flex-col overflow-auto">
      {isLoading ? (
        <div className="flex grow flex-col">
          {Array.from({ length: 10 }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static list
            <TransactionRowSkeleton key={i} />
          ))}
        </div>
      ) : isError ? (
        <div className="flex grow items-center justify-center text-alert-warn">
          {t("The trades couldn't be read. Trying again.")}
        </div>
      ) : !transactions.length ? (
        <div className="flex grow items-center justify-center text-balance px-12 text-center text-body-secondary">
          {activeTab === "my"
            ? t("No trades from your accounts on this subnet yet.")
            : t("No trades yet")}
        </div>
      ) : (
        <div className="flex grow flex-col">
          {transactions.map((tx) => (
            <TransactionRow
              key={tx.id}
              alphaToken={alphaToken}
              taoToken={taoToken}
              transaction={tx}
              showPrice={activeTab === "all"}
            />
          ))}
        </div>
      )}
    </div>
  )
}

const TransactionRow: FC<{
  taoToken: SubNativeToken
  alphaToken: SubDTaoToken
  transaction: SubnetTransaction
  showPrice?: boolean
}> = ({ taoToken, alphaToken, transaction, showPrice }) => {
  const { t } = useTranslation()

  const { isBuy, account } = transaction
  const time = <DistanceToNow timestamp={transaction.time} />
  const silt = <TokensAndFiat noFiat noCountUp tokenId={taoToken.id} planck={transaction.silt} />
  const alpha = (
    <TokensAndFiat noFiat noCountUp tokenId={alphaToken.id} planck={transaction.alpha} />
  )

  return (
    <div className="flex h-28 min-w-[22rem] shrink-0 items-center justify-between gap-8 whitespace-nowrap pr-8 pl-12 text-left text-sm">
      <div className="flex items-center gap-8">
        <TransactionAvatar isBuy={isBuy} address={account} />
        <div className="flex flex-col gap-2">
          {showPrice ? (
            <>
              <div>
                <AccountNameOrAddress address={account} />
              </div>
              <div className="text-grey-500 text-xs">{time}</div>
            </>
          ) : (
            <>
              <div className="font-semibold">{isBuy ? t("Buy") : t("Sell")}</div>
              <div className="text-grey-500 text-xs">
                {time}
                <Address className="ml-4 text-body-secondary" address={account} />
              </div>
            </>
          )}
        </div>
      </div>
      <div className="flex flex-col items-end gap-2">
        <div className="flex items-baseline gap-4">
          {isBuy ? (
            <>
              <span>{silt}</span>
              <span className="text-body-secondary">→</span>
              <span className="text-primary">{alpha}</span>
            </>
          ) : (
            <>
              <span className="text-primary">{alpha}</span>
              <span className="text-body-secondary">→</span>
              <span>{silt}</span>
            </>
          )}
        </div>
        <div className="text-grey-500 text-xs">
          {rateText(alphaToken.symbol, transaction.price)}
        </div>
      </div>
    </div>
  )
}

const TransactionRowSkeleton: FC = () => {
  return (
    <div className="flex h-28 min-w-[22rem] animate-pulse items-center justify-between pr-8 pl-12 text-sm">
      <div className="flex items-center gap-8">
        <div className="size-[2.25rem] rounded-full bg-grey-800"></div>
        <div className="flex flex-col gap-3">
          <div>
            <div className="h-7 w-48 rounded-xs bg-grey-800"></div>
          </div>
          <div className="text-grey-500 text-xs">
            <div className="h-6 w-32 rounded-xs bg-grey-800"></div>
          </div>
        </div>
      </div>
      <div className="flex flex-col items-end gap-3">
        <div>
          <div className="h-7 w-32 rounded-xs bg-grey-800"></div>
        </div>
        <div className="text-grey-500 text-xs">
          <div className="h-6 w-48 rounded-xs bg-grey-800"></div>
        </div>
      </div>
    </div>
  )
}
