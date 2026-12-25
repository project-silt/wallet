// SPDX-License-Identifier: GPL-3.0-or-later
import { useStakeStatus } from "@ui/silt/useStakeStatus"
import { cn } from "@ui/util/cn"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

/** Where an account's staked SILT stands, in rounds (rounds.ts stakeStatus). */
export const StakeStatus: FC<{ address: string | undefined; className?: string }> = ({
  address,
  className,
}) => {
  const { t } = useTranslation()
  const status = useStakeStatus(address)
  if (!status) return null
  return (
    <span className={cn("block text-body-secondary text-xs", className)} data-testid="stake-status">
      {t(status)}
    </span>
  )
}
