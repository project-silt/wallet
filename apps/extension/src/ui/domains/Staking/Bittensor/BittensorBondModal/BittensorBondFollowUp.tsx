import { useCallback } from "react"

import { SiltTxProgress } from "../components/SiltTxProgress"
import { useBittensorBondModal } from "../hooks/useBittensorBondModal"
import { useBittensorBondWizard } from "../hooks/useBittensorBondWizard"

export const BittensorBondFollowUp = () => {
  const { close } = useBittensorBondModal()
  const { networkId, review, setStep } = useBittensorBondWizard()

  const handleStartAgain = useCallback(() => {
    review.startAgain()
    setStep("review")
  }, [review, setStep])

  return (
    <div className="size-full p-12 pt-24">
      <SiltTxProgress
        result={review.result}
        networkId={networkId}
        onClose={close}
        onStartAgain={handleStartAgain}
      />
    </div>
  )
}
