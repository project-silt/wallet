import { subDTaoTokenId } from "@talismn/chaindata-provider"
import { useSwap } from "@ui/domains/Swap/SwapProvider"
import { type FC, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { BITTENSOR_NETWORK_ID } from "../../subnets/constants"
import { SwapBuyInput } from "./SwapBuyInput"
import { SwapBuyOutput } from "./SwapBuyOutput"
import {
  SwapBalance,
  SwapInputsContainer,
  SwapPanel,
  SwapPanelFooter,
  SwapPanelWarnings,
} from "./SwapTabShared"

export const SwapBuyTabContent: FC<{ netuid: number }> = ({ netuid }) => {
  const { t } = useTranslation()
  // the other side is always SILT
  const stateInit = useMemo(
    () => ({
      toTokenId: subDTaoTokenId(BITTENSOR_NETWORK_ID, netuid),
    }),
    [netuid]
  )

  return (
    <SwapPanel stateInit={stateInit} label={t("Confirm buy")} id="tao-swap-buy-tab">
      <div className="flex w-full grow flex-col gap-10 overflow-y-auto overflow-x-hidden p-8">
        <SwapInputsContainer label={t("Spend")}>
          <SwapBuyInput />
        </SwapInputsContainer>
        <SwapInputsContainer label={t("Receive")} right={<FreeAlpha />}>
          <SwapBuyOutput />
        </SwapInputsContainer>
        <SwapPanelWarnings />
      </div>
      <SwapPanelFooter label={t("Buy")} color="buy" />
    </SwapPanel>
  )
}

const FreeAlpha: FC = () => {
  const { toBalance, toTokenId } = useSwap()
  return <SwapBalance amount={toBalance} tokenId={toTokenId} />
}
