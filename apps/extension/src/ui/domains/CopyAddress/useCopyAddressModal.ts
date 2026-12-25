import { bind } from "@react-rxjs/core"
import { detectAddressEncoding, encodeAnyAddress } from "@talismn/crypto"
import { useGlobalOpenClose } from "@ui/hooks/useGlobalOpenClose"
import { BITTENSOR_NETWORK_ID } from "@ui/state/bittensor"
import { useNetworksMapById } from "@ui/state/chaindata"
import { copyAddress } from "@ui/util/copyAddress"
import { useCallback } from "react"
import { BehaviorSubject } from "rxjs"

import type { CopyAddressWizardInputs } from "./types"

const copyAddressInputs$ = new BehaviorSubject<CopyAddressWizardInputs>({})

const setCopyAddressInputs = (inputs: CopyAddressWizardInputs) => {
  copyAddressInputs$.next(inputs)
}

const [useCopyAddressInputs] = bind(copyAddressInputs$)

export const useCopyAddressModal = () => {
  const { open: innerOpen, close, isOpen } = useGlobalOpenClose("copyAddressModal")
  const chainsMap = useNetworksMapById({ platform: "polkadot" })
  const inputs = useCopyAddressInputs()

  const open = useCallback(
    (inputs: CopyAddressWizardInputs = {}) => {
      const opts = { ...inputs, networkId: inputs.networkId ?? BITTENSOR_NETWORK_ID }
      // skip wizard if we have all information we need, unless qr is explicitely requested
      if (opts?.address && !opts.qr) {
        const onQrClick = opts && opts.qr !== false ? () => open({ ...opts, qr: true }) : undefined

        if (!opts.address) return

        const chain = opts.networkId ? chainsMap[opts.networkId] : null

        const addressEncoding = detectAddressEncoding(opts.address)

        switch (addressEncoding) {
          case "ss58": {
            if (chain) {
              copyAddress(encodeAnyAddress(opts.address, { ss58Format: chain.prefix }), onQrClick)
              return
            }
            break
          }
        }
      }

      // display the wizard
      setCopyAddressInputs(opts)
      innerOpen()
    },
    [chainsMap, innerOpen]
  )

  return {
    isOpen,
    open,
    close,
    inputs,
  }
}
