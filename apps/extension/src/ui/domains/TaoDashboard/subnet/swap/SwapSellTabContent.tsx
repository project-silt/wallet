import { subDTaoTokenId } from "@talismn/chaindata-provider"
import { useSwap } from "@ui/domains/Swap/SwapProvider"
import { type FC, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { BITTENSOR_NETWORK_ID } from "../../subnets/constants"
import { SellPositionPill, SwapSellInput } from "./SwapSellInput"
import { SwapSellOutput } from "./SwapSellOutput"
import {
  SwapBalance,
  SwapInputsContainer,
  SwapPanel,
  SwapPanelFooter,
  SwapPanelWarnings,
} from "./SwapTabShared"

export const SwapSellTabContent: FC<{ netuid: number }> = ({ netuid }) => {
  const { t } = useTranslation()
  // the other side is always SILT
  const stateInit = useMemo(
    () => ({
      fromTokenId: subDTaoTokenId(BITTENSOR_NETWORK_ID, netuid),
    }),
    [netuid]
  )

  return (
    <SwapPanel stateInit={stateInit} label={t("Confirm sell")} id="tao-swap-sell-tab">
      <div className="flex w-full grow flex-col gap-5 overflow-y-auto overflow-x-hidden p-8">
        <SwapInputsContainer label={t("Sell")}>
          <SwapSellInput />
        </SwapInputsContainer>
        <SwapInputsContainer
          label={t("Receive")}
          right={
            <div className="flex min-w-0 items-center gap-4">
              <SellPositionPill />
              <SiltBalance />
            </div>
          }
        >
          <SwapSellOutput />
        </SwapInputsContainer>
        <SwapPanelWarnings />
      </div>
      <SwapPanelFooter label={t("Sell")} color="sell" />
    </SwapPanel>
  )
}

const SiltBalance: FC = () => {
  const { toBalance, toTokenId } = useSwap()
  return <SwapBalance amount={toBalance} tokenId={toTokenId} />
}
