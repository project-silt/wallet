import { ValidatorLabel } from "@ui/domains/Staking/shared/ValidatorLabel"
import { useValidatorLabels } from "@ui/silt/hooks"
import { useShownAddress } from "@ui/state/siltAddresses"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

/** The validators an account stakes with. Undefined: not read yet. */
export const StakingValidators: FC<{ targets: string[] | null | undefined }> = ({ targets }) => {
  const { t } = useTranslation()
  const only = targets?.length === 1 ? targets[0] : undefined
  const label = useValidatorLabels(only ? [only] : [], "stash")
  const full = useShownAddress(only)

  if (targets === undefined) return null
  if (!targets?.length) return <>{t("None chosen")}</>
  if (!only) return <>{t("{{count}} validators", { count: targets.length })}</>

  return (
    <span className="flex min-w-0" title={full ?? only}>
      <ValidatorLabel text={label(only)} />
    </span>
  )
}
