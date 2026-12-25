import { useSwapModal } from "../hooks/useSwapModal"
import { useSwap } from "../SwapProvider"
import { SwapConfirm } from "./SwapConfirm"
import { SwapForm, SwapFormShimmer } from "./SwapForm"
import { SwapProgress } from "./SwapProgress"

export const SwapWizard = () => {
  const { swapView, isInitializing } = useSwap()

  switch (swapView) {
    case "form":
      return isInitializing ? <SwapFormShimmer /> : <SwapForm />
    case "confirm":
      return <SwapConfirm />
    case "submitted":
      return <SwapSubmitted />
  }
}

const SwapSubmitted = () => {
  const { submittedHash } = useSwap()
  const { close: closeSwapTokensModal } = useSwapModal()

  if (!submittedHash) return null

  return <SwapProgress hash={submittedHash} onClose={closeSwapTokensModal} />
}
