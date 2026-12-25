import type { Address } from "@core/types/base"
import type { TokenId } from "@talismn/chaindata-provider"
import { useGlobalOpenClose } from "@ui/hooks/useGlobalOpenClose"
import { useCallback } from "react"

import { useResetBondWizard } from "./useBondWizard"

export const useBondModal = () => {
  const reset = useResetBondWizard()

  const { isOpen, open: innerOpen, close } = useGlobalOpenClose("BondModal")

  const open = useCallback(
    ({ address, tokenId }: { address: Address; tokenId: TokenId }) => {
      reset({
        address,
        tokenId,
        step: "form",
      })

      // then open the modal
      innerOpen()
    },
    [innerOpen, reset]
  )

  return { isOpen, open, close }
}
