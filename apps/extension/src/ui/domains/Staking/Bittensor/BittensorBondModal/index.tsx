import { Modal } from "@ui/components/Modal"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { cn } from "@ui/util/cn"
import { IS_POPUP } from "@ui/util/constants"
import { WINDOW_HEIGHT } from "@ui/util/windowHeight"
import { Suspense } from "react"

import { STAKING_MODAL_CONTENT_CONTAINER_ID } from "../../shared/ModalContent"
import { useBittensorBondModal } from "../hooks/useBittensorBondModal"
import { BittensorBondWizardProvider } from "../hooks/useBittensorBondWizard"
import { BittensorBondModalRouter } from "./Forms"

export const BittensorBondModal = () => {
  const { isOpen, close } = useBittensorBondModal()

  return (
    <Modal containerId="main" isOpen={isOpen} onDismiss={close}>
      <div
        id={STAKING_MODAL_CONTENT_CONTAINER_ID} // acts as containerId for sub modals & drawers
        className={cn(
          "relative flex w-100 max-w-dvw flex-col overflow-hidden bg-black",
          WINDOW_HEIGHT,
          !IS_POPUP && "rounded border border-grey-850"
        )}
      >
        <BittensorBondWizardProvider>
          <Suspense fallback={<SuspenseTracker name="BittensorBondModal" />}>
            <BittensorBondModalRouter />
          </Suspense>
        </BittensorBondWizardProvider>
      </div>
    </Modal>
  )
}
