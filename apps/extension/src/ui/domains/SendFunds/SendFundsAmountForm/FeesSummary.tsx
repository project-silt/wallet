import { LoaderIcon } from "@talismn/icons"
import { cn } from "@ui/util/cn"
import { formatFee } from "@ui/util/formatBalance"
import { useTranslation } from "react-i18next"
import { NetworkLogo } from "../../Networks/NetworkLogo"
import { SendFundsFeeTooltip } from "../SendFundsFeeTooltip"
import { useSendFunds } from "../useSendFunds"
import { Container } from "./Container"

const NetworkRow = () => {
  const [t] = useTranslation()

  const { network } = useSendFunds()

  return (
    <div className="flex w-full items-center justify-between">
      <div>{t("Network")}</div>
      <div className="flex items-center gap-2">
        <NetworkLogo networkId={network?.id} className="inline-block text-base" />
        <div>{network?.name}</div>
      </div>
    </div>
  )
}

export const FeesSummary = () => {
  const { t } = useTranslation()
  const { feeToken, estimatedFee, isLoading } = useSendFunds()

  return (
    <Container className={cn("space-y-4 px-8 py-4", isLoading && !estimatedFee && "animate-pulse")}>
      <NetworkRow />
      <div className="flex w-full items-center justify-between gap-4">
        <div className="whitespace-nowrap">
          {t("Network fee")} <SendFundsFeeTooltip />
        </div>
        <div
          className={cn(
            "flex grow items-center justify-end gap-2 truncate",
            isLoading && estimatedFee && "animate-pulse"
          )}
        >
          {isLoading && !estimatedFee && (
            <div className="flex items-center gap-2 text-body-disabled">
              <span>{t("Validating transaction")}</span>
              <LoaderIcon className="animate-spin-slow" />
            </div>
          )}
          {estimatedFee && feeToken && <span>{formatFee(estimatedFee.planck)} SILT</span>}
        </div>
      </div>
    </Container>
  )
}
