import type { FC } from "react"
import { useTranslation } from "react-i18next"

import { useStakingTerms } from "./useStakingTerms"

/**
 * Who stakes behind a validator unstakes at once (silt/NPOS.md). A validator, or one until
 * recently, waits (audit WB-10).
 */
export const StakingUnbondingPeriod: FC<{ address: string | undefined }> = ({ address }) => {
  const { t } = useTranslation()
  const { data, error } = useStakingTerms(address)
  if (error) return <>{t("Can't be read")}</>
  if (data === undefined) return <>…</>
  return data?.waits ? (
    <>{t("{{count}} daily reward rounds", { count: data.waits })}</>
  ) : (
    <>{t("Instant")}</>
  )
}
