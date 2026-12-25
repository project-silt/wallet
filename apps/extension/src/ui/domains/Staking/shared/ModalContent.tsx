import { cn } from "@ui/util/cn"
import { IS_POPUP } from "@ui/util/constants"
import { WINDOW_HEIGHT } from "@ui/util/windowHeight"

type ModalContentProps = {
  ModalHeader: React.ComponentType
  ModalBody: React.ComponentType
}

export const STAKING_MODAL_CONTENT_CONTAINER_ID = "StakingModalDialog"

export const ModalContent = ({ ModalHeader, ModalBody }: ModalContentProps) => {
  return (
    <div
      id={STAKING_MODAL_CONTENT_CONTAINER_ID} // acts as containerId for sub modals
      className={cn(
        "relative flex w-100 max-w-dvw flex-col overflow-hidden bg-black",
        WINDOW_HEIGHT,
        !IS_POPUP && "rounded border border-grey-850"
      )}
    >
      <ModalHeader />
      <div className="flex min-h-0 grow flex-col p-12 pt-0">
        <ModalBody />
      </div>
    </div>
  )
}
