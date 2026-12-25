import { Modal } from "@ui/components/Modal"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { Suspense } from "react"
import { useTranslation } from "react-i18next"
import { BittensorStakingModalHeader } from "../Bittensor/components/BittensorModalHeader"

import { ModalContent } from "../shared/ModalContent"
import { BondForm } from "./BondForm"
import { BondReview } from "./BondReview"
import { useBondModal } from "./hooks/useBondModal"
import { useBondWizard } from "./hooks/useBondWizard"
import { RewardsBackReview } from "./RewardsBackReview"

const ModalHeader = () => {
  const { t } = useTranslation()
  const { step, setStep } = useBondWizard()
  const { close } = useBondModal()

  return (
    <BittensorStakingModalHeader
      title={
        step === "review"
          ? t("Confirm staking")
          : step === "rewards"
            ? t("Staking rewards")
            : t("Staking")
      }
      onBackClick={step !== "form" ? () => setStep("form") : undefined}
      onCloseModal={close}
      withClose
    />
  )
}

const ModalBody = () => {
  const { step } = useBondWizard()

  switch (step) {
    case "form":
      return <BondForm />
    case "review":
      return <BondReview />
    case "rewards":
      return <RewardsBackReview />
  }
}

export const BondModal = () => {
  const { isOpen, close } = useBondModal()

  return (
    <Modal containerId="main" isOpen={isOpen} onDismiss={close}>
      <Suspense fallback={<SuspenseTracker name="BondModal" />}>
        <ModalContent ModalHeader={ModalHeader} ModalBody={ModalBody} />
      </Suspense>
    </Modal>
  )
}
