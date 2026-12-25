import { InfoIcon } from "@talismn/icons"
import { WithTooltip } from "@ui/components/WithTooltip"
import { formatFee } from "@ui/util/formatBalance"
import { useTranslation } from "react-i18next"
import { TokensAndFiat } from "../Asset/TokensAndFiat"
import { useSendFunds } from "./useSendFunds"

export const SendFundsFeeTooltip = () => {
  const { t } = useTranslation()
  const { feeToken, feeTokenBalance, estimatedFee } = useSendFunds()
  if (!feeToken || !feeTokenBalance || !estimatedFee) return null

  return (
    <WithTooltip
      className="ml-1"
      tooltip={
        <div className="grid grid-cols-2 gap-2">
          <div>{t("Estimated fee:")}</div>
          <div className="text-right">{formatFee(estimatedFee.planck)} SILT</div>
          <div>{t("Balance:")}</div>
          <div className="text-right">
            <TokensAndFiat
              planck={feeTokenBalance.transferable.planck}
              tokenId={feeToken.id}
              noCountUp
            />
          </div>
        </div>
      }
    >
      <InfoIcon className="inline align-text-top text-sm" />
    </WithTooltip>
  )
}
