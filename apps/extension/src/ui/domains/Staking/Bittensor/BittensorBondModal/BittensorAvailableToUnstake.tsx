import { TokensAndFiat } from "@ui/domains/Asset/TokensAndFiat"
import { useTranslation } from "react-i18next"

import { useBittensorBondWizard } from "../hooks/useBittensorBondWizard"

/** Free alpha when staking, alpha that isn't locked when unstaking. */
export const BittensorAvailableToUnstake = () => {
  const { t } = useTranslation()
  const { account, dtaoToken, availablePlancks, isAvailableError } = useBittensorBondWizard()

  if (!account) return null

  return (
    <div className="flex items-center gap-2 text-body-secondary" data-testid="available-alpha">
      {isAvailableError ? (
        <span className="text-alert-warn">{t("Couldn't be read")}</span>
      ) : availablePlancks === undefined ? (
        <span className="animate-pulse rounded-xs bg-grey-700 text-grey-700">0.0000 TOKEN</span>
      ) : (
        <TokensAndFiat
          planck={availablePlancks}
          tokenId={dtaoToken?.id}
          noCountUp
          tokensClassName="text-body"
        />
      )}
    </div>
  )
}
