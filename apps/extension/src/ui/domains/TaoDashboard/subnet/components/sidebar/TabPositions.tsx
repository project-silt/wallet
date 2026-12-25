// SPDX-License-Identifier: GPL-3.0-or-later
import { subDTaoTokenId } from "@talismn/chaindata-provider"
import { PillButton } from "@ui/components/PillButton"
import { ScrollContainer } from "@ui/components/ScrollContainer"
import { AccountIcon } from "@ui/domains/Account/AccountIcon"
import { TokensAndFiat } from "@ui/domains/Asset/TokensAndFiat"
import { BittensorValidatorName } from "@ui/domains/Portfolio/AssetDetails/DashboardTokenBalances/BittensorValidatorName"
import { useBittensorBondModal } from "@ui/domains/Staking/Bittensor/hooks/useBittensorBondModal"
import { useAlphaPositions } from "@ui/domains/Staking/hooks/bittensor/useAlphaPositions"
import { useAccounts } from "@ui/state/accounts"
import { type FC, type ReactNode, useMemo } from "react"
import { useTranslation } from "react-i18next"

import { AccountNameOrAddress } from "../../../shared/AccountNameOrAddress"
import { BITTENSOR_NETWORK_ID } from "../../../subnets/constants"

type Row = {
  address: string
  /** undefined: free alpha */
  hotkey?: string
  amount: bigint
}

/** The free and staked alpha of the wallet's own accounts on one subnet. */
export const TabPositions: FC<{ netuid: number }> = ({ netuid }) => {
  const { t } = useTranslation()
  const { data, isLoading, isError } = useAlphaPositions()
  const accounts = useAccounts("owned")
  const { open } = useBittensorBondModal()

  const rows = useMemo(
    () =>
      (data ?? []).flatMap(({ address, positions }) => {
        const position = positions.find((p) => p.netuid === netuid)
        if (!position) return []
        const staked = position.staked.map(
          ({ hotkey, amount }): Row => ({ address, hotkey, amount })
        )
        return position.free > 0n ? [{ address, amount: position.free }, ...staked] : staked
      }),
    [data, netuid]
  )

  if (!accounts.length)
    return <Message>{t("Add an account to see its tokens on this subnet")}</Message>
  if (isError)
    return (
      <Message className="text-alert-warn">
        {t("Your subnet tokens couldn't be read. Trying again.")}
      </Message>
    )
  if (isLoading)
    return <Message className="animate-pulse">{t("Reading your subnet tokens")}</Message>
  if (!rows.length) return <Message>{t("You have no tokens of this subnet")}</Message>

  return (
    <ScrollContainer
      className="flex max-h-full w-full flex-col rounded-lg bg-grey-850"
      innerClassName="h-auto min-h-0"
    >
      {rows.map(({ address, hotkey, amount }) => (
        <div
          key={`${address}:${hotkey ?? "free"}`}
          className="flex h-28 items-center gap-6 px-8 text-sm"
          data-testid="subnet-position"
        >
          <AccountIcon address={address} className="shrink-0 text-xl" />
          <div className="flex grow flex-col gap-2 overflow-hidden">
            <TokensAndFiat
              tokenId={subDTaoTokenId(BITTENSOR_NETWORK_ID, netuid)}
              planck={amount}
              noFiat
              noCountUp
              isBalance
              // a staked 0.1 can be 0.099999999 on chain: cut to two decimals it read 0.09 (BH-32);
              // four, as other amounts, and the exact one in its tip
              fixed={4}
            />
            <div className="flex min-w-0 whitespace-pre text-body-secondary text-xs">
              <span className="truncate">
                <AccountNameOrAddress address={address} />
              </span>
              <span className="shrink-0">{", "}</span>
              {hotkey ? <BittensorValidatorName hotkey={hotkey} /> : t("not staked")}
            </div>
          </div>
          <PillButton
            size="xs"
            onClick={() =>
              open({
                stakeDirection: hotkey ? "unbond" : "bond",
                networkId: BITTENSOR_NETWORK_ID,
                netuid,
                address,
                hotkey,
              })
            }
          >
            {hotkey ? t("Unstake") : t("Stake")}
          </PillButton>
        </div>
      ))}
    </ScrollContainer>
  )
}

const Message: FC<{ children: ReactNode; className?: string }> = ({ children, className }) => (
  <div className="flex h-64 w-full items-center justify-center rounded-lg bg-grey-850 p-12 text-center text-body-secondary text-sm">
    <div className={className}>{children}</div>
  </div>
)
