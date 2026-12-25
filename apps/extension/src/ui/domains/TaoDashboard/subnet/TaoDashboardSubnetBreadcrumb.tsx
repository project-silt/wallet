import { ChevronDownIcon } from "@talismn/icons"
import { Breadcrumb, type BreadcrumbItem } from "@ui/components/Breadcrumb"
import { useSubnetTokens } from "@ui/domains/TaoDashboard/hooks/useSubnetTokens"
import { useNavigateWithQuery } from "@ui/hooks/useNavigateWithQuery"
import { subnetLabel } from "@ui/silt/chain/units"
import { type FC, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { SubnetTicker } from "../shared/SubnetTicker"
import { useTaoDashboardSubnetPickerModal } from "./TaoDashboardSubnetPickerModal"

const hasTicker = (name: string | undefined, ticker: string) =>
  !!name
    ?.toUpperCase()
    .split(/[^\p{L}\p{N}]+/u)
    .includes(ticker.toUpperCase())

export const TaoDashboardSubnetBreadcrumb: FC<{ netuid: number }> = ({ netuid }) => {
  const { t } = useTranslation()
  const navigate = useNavigateWithQuery()

  const { alphaToken: token } = useSubnetTokens(netuid)
  const { open } = useTaoDashboardSubnetPickerModal()

  const items = useMemo(
    (): BreadcrumbItem[] =>
      token
        ? [
            {
              label: t("All subnets"),
              onClick: () => navigate("/bittensor/subnets"),
            },
            {
              label: (
                <span className="flex items-center gap-4 text-body">
                  <span>{subnetLabel(netuid, token.subnetName)}</span>
                  {/* once is enough: many subnets have their ticker in their name */}
                  {!hasTicker(token.subnetName, token.symbol) && <SubnetTicker token={token} />}
                  <ChevronDownIcon className="text-md" />
                </span>
              ),
              onClick: () => open({ netuid }),
              className: "bg-grey-800 hover:bg-grey-750",
            },
          ]
        : [],
    [navigate, netuid, open, t, token]
  )

  return <Breadcrumb items={items} />
}
