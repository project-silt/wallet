// SPDX-License-Identifier: GPL-3.0-or-later
import { SignAlertMessage } from "@ui/domains/Sign/SignAlertMessage"
import { isDiverted } from "@ui/silt/payee"
import { useAccountByAddress } from "@ui/state/accounts"
import { useShortAddress, useShownAddress } from "@ui/state/siltAddresses"
import { cn } from "@ui/util/cn"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

import { useStakingTerms } from "./useStakingTerms"

/** Where the staking rewards of an account go, as a row of a staking screen (audit WB-6). */
export const StakingRewardsToRow: FC<{ address: string | undefined; className?: string }> = ({
  address,
  className,
}) => {
  const { t } = useTranslation()
  const { data, error } = useStakingTerms(address)
  const to = data?.rewards
  const account = to && "account" in to ? to.account : undefined
  const own = useAccountByAddress(to?.kind === "own" ? account : undefined)
  const short = useShortAddress(account)
  const full = useShownAddress(account)
  // nothing staked yet: the review of a first stake names it
  if (data === null) return null

  const text = () => {
    switch (to?.kind) {
      case "stake":
        return t("Your stake")
      case "free":
        return t("This account")
      case "own":
        return own?.name ?? short
      case "elsewhere":
        return short
      case "nobody":
        return t("Nobody")
      case "unreadable":
        return t("Can't be read")
      default:
        return error ? t("Can't be read") : "…"
    }
  }
  return (
    <div
      className={cn("flex items-center justify-between gap-8 text-xs", className)}
      data-testid="rewards-to"
    >
      <div className="whitespace-nowrap">{t("Rewards go to")}</div>
      <div
        title={full ?? account}
        className={cn("truncate", isDiverted(to) ? "text-alert-warn" : "text-body")}
      >
        {text()}
      </div>
    </div>
  )
}

/** Rewards that go to someone else or nobody, with the way back. */
export const DivertedRewardsNotice: FC<{
  address: string | undefined
  onSetBack: () => void
}> = ({ address, onSetBack }) => {
  const { data } = useStakingTerms(address)
  const to = data?.rewards
  if (!isDiverted(to)) return null
  const account = to && "account" in to ? to.account : undefined
  return <Diverted account={account} onSetBack={onSetBack} />
}

const Diverted: FC<{ account: string | undefined; onSetBack: () => void }> = ({
  account,
  onSetBack,
}) => {
  const { t } = useTranslation()
  const short = useShortAddress(account)
  const full = useShownAddress(account)
  return (
    <div data-testid="diverted-rewards" className="shrink-0">
      <SignAlertMessage type="error" iconSize="lg">
        <p title={full ?? account}>
          {account
            ? t("Your staking rewards go to {{address}}, which isn't one of your accounts.", {
                address: short,
              })
            : t("Your staking rewards go to nobody: they are not paid out.")}
        </p>
        <button type="button" className="font-bold underline" onClick={onSetBack}>
          {t("Send them to my stake again")}
        </button>
      </SignAlertMessage>
    </div>
  )
}
