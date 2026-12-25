// SPDX-License-Identifier: GPL-3.0-or-later
import { Modal } from "@ui/components/Modal"
import { STAKING_MODAL_CONTENT_CONTAINER_ID } from "@ui/domains/Staking/shared/ModalContent"
import { createGlobalOpenClose } from "@ui/hooks/createGlobalOpenClose"
import { useSubnetDeveloperMode } from "@ui/silt/useSubnetTools"
import { cn } from "@ui/util/cn"
import { WINDOW_HEIGHT } from "@ui/util/windowHeight"

import { RegisterSubnetForm } from "./RegisterSubnetForm"

export const [useRegisterSubnetModal] = createGlobalOpenClose<void>()

export const RegisterSubnetModal = () => {
  const { isOpen, close } = useRegisterSubnetModal()
  // Settings → Subnet tools is its only entry point: with subnet developer mode off it never opens
  const on = useSubnetDeveloperMode()

  return (
    <Modal containerId="main" isOpen={isOpen && on} onDismiss={close}>
      <div
        id={STAKING_MODAL_CONTENT_CONTAINER_ID} // acts as containerId for sub modals & drawers
        className={cn(
          "relative flex w-100 max-w-dvw flex-col overflow-hidden rounded border border-grey-850 bg-black",
          WINDOW_HEIGHT
        )}
      >
        <RegisterSubnetForm onClose={close} />
      </div>
    </Modal>
  )
}
