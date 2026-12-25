import { api } from "@ui/api"
import { PillButton } from "@ui/components/PillButton"
import { useNetwork } from "@ui/silt/hooks"
import { cn } from "@ui/util/cn"
import { type FC, useCallback } from "react"
import { useTranslation } from "react-i18next"

/** Says so when the wallet isn't on Silt mainnet, next to the version. Opens the network setting. */
export const NetworkPill: FC<{ className?: string }> = ({ className }) => {
  const { t } = useTranslation()
  const network = useNetwork()

  const handleClick = useCallback(() => {
    api.dashboardOpen("/settings/network")
  }, [])

  if (!network || network.id === "mainnet") return null

  return (
    <PillButton
      className={cn("rounded-3xl bg-alert-warn/10 text-alert-warn uppercase", className)}
      onClick={handleClick}
      data-testid="network-badge"
    >
      {network.id === "testnet"
        ? t("Testnet")
        : network.id === "local"
          ? t("Local node")
          : t("Custom node")}
    </PillButton>
  )
}
