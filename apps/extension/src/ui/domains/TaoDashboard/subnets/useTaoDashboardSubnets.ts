import { type Balance, Balances } from "@talismn/balances"
import { type SubDTaoToken, subDTaoTokenId } from "@talismn/chaindata-provider"
import { isAddressEqual } from "@talismn/crypto"
import { usePortfolioNavigation } from "@ui/domains/Portfolio/usePortfolioNavigation"
import { useCombinedSubnetData } from "@ui/domains/Staking/hooks/bittensor/dTao/useCombinedSubnetData"
import { marketCap } from "@ui/silt/chain/subnetFigures"
import { useAccounts } from "@ui/state/accounts"
import { useBalances, useBalancesReadStatus } from "@ui/state/balances"
import { useBittensorValidators } from "@ui/state/bittensor"
import { useTokensMap } from "@ui/state/chaindata"
import { useMemo } from "react"
import { useSubnetPriceHistory } from "../hooks/useSubnetPriceHistory"
import type { TimePeriod } from "../shared/types"
import { raoToTao } from "../shared/util"
import { BITTENSOR_NETWORK_ID } from "./constants"

const NO_NETUIDS: number[] = []

export const useTaoDashboardSubnets = (period: TimePeriod) => {
  const tokens = useTokensMap()
  const data = useCombinedSubnetData(BITTENSOR_NETWORK_ID)
  const { status: stakesStatus, data: validators } = useBittensorValidators()
  const { selectedAccounts } = usePortfolioNavigation()
  const ownedAccounts = useAccounts("owned")

  const balances = useBalances("all")
  const balancesStatus = useBalancesReadStatus()

  const netuidsKey = data.subnetData.map((s) => s.netuid).join(",")
  const netuids = useMemo(
    () => (netuidsKey ? netuidsKey.split(",").map(Number) : NO_NETUIDS),
    [netuidsKey]
  )
  const history = useSubnetPriceHistory(netuids, period)

  const balancesPerNetuid = useMemo(() => {
    return balances.each.reduce((acc, b) => {
      if (
        b.token?.type === "substrate-dtao" &&
        b.token.networkId === BITTENSOR_NETWORK_ID &&
        selectedAccounts.some((acc) => isAddressEqual(acc.address, b.address))
      ) {
        if (!acc.has(b.token.netuid)) acc.set(b.token.netuid, [])
        acc.get(b.token.netuid)?.push(b)
      }
      return acc
    }, new Map<number, Balance[]>())
  }, [balances, selectedAccounts])

  const stakedPerNetuid = useMemo(() => {
    const staked = new Map<number, bigint>()
    for (const { stakeByNetuid } of validators ?? [])
      for (const [netuid, amount] of Object.entries(stakeByNetuid))
        staked.set(Number(netuid), (staked.get(Number(netuid)) ?? 0n) + amount)
    return staked
  }, [validators])

  const subnets = useMemo(() => {
    return data.subnetData.flatMap((subnet) => {
      const token = tokens[subDTaoTokenId(BITTENSOR_NETWORK_ID, subnet.netuid)] as
        | SubDTaoToken
        | undefined
      if (!token) return []

      const prices = history.get(subnet.netuid)
      const price = subnet.price ?? undefined
      const staked = stakedPerNetuid.get(subnet.netuid) ?? 0n

      const ownBalances = balancesPerNetuid.get(subnet.netuid)
      const sum = ownBalances ? new Balances(ownBalances).sum : null
      const signable = ownBalances?.filter((b) =>
        ownedAccounts.some((a) => isAddressEqual(a.address, b.address))
      )

      return {
        netuid: subnet.netuid,
        token,

        price,
        /** percent over the period; undefined: unknown */
        priceChange: (period === "1d" ? subnet.priceChange24h : prices?.priceChange) ?? undefined,
        /** SILT traded over the period */
        volume:
          period === "1d"
            ? subnet.volume24h === null || subnet.volume24h === undefined
              ? undefined
              : raoToTao(subnet.volume24h)
            : prices?.volume,
        /** alpha in circulation at the last price, in SILT, as siltapp */
        mcap: (() => {
          const cap =
            subnet.supply === undefined ? null : marketCap(subnet.supply, subnet.lastPrice)
          return cap === null ? undefined : raoToTao(cap)
        })(),
        /** free and staked alpha of the selected accounts, in grains */
        balance: sum?.planck.total ?? 0n,
        /** the same in SILT, for sorting and display; null: the subnet never traded */
        balanceSilt: ownBalances ? (sum?.fiat("silt").total ?? null) : 0,
        // who can stake and unstake here
        stakeAddress: signable?.find((b) => b.free.planck > 0n)?.address,
        unstakeAddress: signable?.find((b) => b.reserved.planck > 0n)?.address,
        /** alpha staked on the subnet by everyone, in grains */
        stakedAlpha: raoToTao(staked),
        stakedSilt: price !== undefined ? raoToTao(staked) * price : undefined,
        /** alpha minted per block, in grains */
        emission: subnet.emission,
        emissionSort: Number(subnet.emission ?? -1n),
        chartData: prices?.closes7d,
        isHistoryLoading: !!prices?.isLoading,
        isHistoryError: !!prices?.isError,
      }
    })
  }, [data.subnetData, tokens, history, stakedPerNetuid, balancesPerNetuid, ownedAccounts, period])

  const isDay = period === "1d"

  return {
    subnets,
    isLoading: data.isListLoading,
    isError: data.isListError,
    loading: {
      price: data.isPriceLoading,
      balance: balancesStatus === "initialising",
      staked: stakesStatus === "loading",
      emission: data.isSubnetsLoading,
      mcap: data.isSubnetsLoading || data.isPriceLoading,
      /** the 24 h figures come for all subnets at once, longer ones per subnet */
      market: isDay && data.isMarketLoading,
    },
    errors: {
      price: data.isPriceError,
      balance: balancesStatus !== "initialising" && balancesStatus !== "live",
      staked: stakesStatus === "error" && !validators?.length,
      emission: data.isSubnetsError,
      mcap: data.isSubnetsError || data.isPriceError,
      market: isDay && data.isMarketError,
    },
    isDay,
  }
}

export type TaoDashboardSubnet = ReturnType<typeof useTaoDashboardSubnets>["subnets"][number]
export type TaoDashboardSubnetsLoading = ReturnType<typeof useTaoDashboardSubnets>["loading"]
export type TaoDashboardSubnetsErrors = ReturnType<typeof useTaoDashboardSubnets>["errors"]
