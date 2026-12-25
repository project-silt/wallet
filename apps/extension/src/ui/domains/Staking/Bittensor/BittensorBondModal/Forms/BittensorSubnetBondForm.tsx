import { useTranslation } from "react-i18next"

import { useBittensorBondWizard } from "../../hooks/useBittensorBondWizard"
import { BittensorBondFormBase } from "../BittensorBondFormBase"
import { BittensorSelectButton } from "../BittensorSelectButton"

export const BittensorSubnetBondForm = () => (
  <BittensorBondFormBase BondTypeDetails={SubnetStakeDetails} />
)

const SubnetStakeDetails = () => {
  const { t } = useTranslation()
  const { dtaoToken } = useBittensorBondWizard()

  return (
    <div className="flex items-center justify-between gap-8">
      <div className="whitespace-nowrap">{t("Subnet")}</div>
      <div className="truncate text-body">
        <BittensorSelectButton
          label={
            dtaoToken?.netuid ? dtaoToken.name || t(`Subnet {{netuid}}`, dtaoToken) : t("Subnet")
          }
          nextStep="select-subnet"
        />
      </div>
    </div>
  )
}
