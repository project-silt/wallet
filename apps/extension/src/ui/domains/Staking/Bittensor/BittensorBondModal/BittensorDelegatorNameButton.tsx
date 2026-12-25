import { useShortAddress } from "@ui/state/siltAddresses"
import { type FC, useMemo } from "react"
import { useTranslation } from "react-i18next"

import { useCombinedBittensorValidatorsData } from "../../hooks/bittensor/useCombinedBittensorValidatorsData"
import { useBittensorBondWizard } from "../hooks/useBittensorBondWizard"
import { BittensorSelectButton } from "./BittensorSelectButton"

export const BittensorDelegatorNameButton: FC<{
  hotkey: string | undefined | null
  isDisabled?: boolean
  className?: string
}> = ({ hotkey, isDisabled, className }) => {
  const { t } = useTranslation()
  const { netuid } = useBittensorBondWizard()
  const { combinedValidatorsData } = useCombinedBittensorValidatorsData(netuid)

  const validator = useMemo(
    () => combinedValidatorsData.find((data) => data.hotkey === hotkey),
    [combinedValidatorsData, hotkey]
  )

  const short = useShortAddress(hotkey)
  const label = useMemo(() => {
    if (!hotkey) return t("Validator")
    return validator?.label ?? short
  }, [validator, hotkey, short, t])

  return (
    <BittensorSelectButton
      isDisabled={isDisabled}
      label={label}
      nextStep="select-delegate"
      className={className}
    />
  )
}
