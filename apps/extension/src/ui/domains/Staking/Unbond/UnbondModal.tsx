import { Modal } from "@ui/components/Modal"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { cn } from "@ui/util/cn"
import { IS_POPUP } from "@ui/util/constants"
import { WINDOW_HEIGHT } from "@ui/util/windowHeight"
import { Suspense } from "react"
import { useTranslation } from "react-i18next"
import { BittensorStakingModalHeader } from "../Bittensor/components/BittensorModalHeader"

import { UnbondReview } from "./UnbondReview"
import { useUnbondModal } from "./useUnbondModal"

const ModalHeader = () => {
  const { t } = useTranslation()
  const { close } = useUnbondModal()

  return (
    <BittensorStakingModalHeader title={t("Confirm unstaking")} onCloseModal={close} withClose />
  )
}

const Content = () => (
  <div
    id="StakingModalDialog" // acts as containerId for sub modals
    className={cn(
      "relative flex w-100 max-w-dvw flex-col overflow-hidden bg-black",
      WINDOW_HEIGHT,
      !IS_POPUP && "rounded border border-grey-850"
    )}
  >
    <ModalHeader />
    <div className="flex min-h-0 grow flex-col p-12 pt-0">
      <UnbondReview />
    </div>
  </div>
)

export const UnbondModal = () => {
  const { isOpen, close } = useUnbondModal()

  return (
    <Modal containerId="main" isOpen={isOpen} onDismiss={close}>
      <Suspense fallback={<SuspenseTracker name="UnbondModal" />}>
        <Content />
      </Suspense>
    </Modal>
  )
}
