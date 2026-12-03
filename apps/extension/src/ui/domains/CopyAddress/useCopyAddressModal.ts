import { isSiltAccount, siltSection } from "@ui/domains/Silt/selection"
import { useAccounts } from "@ui/state/accounts"
import { api } from "@ui/api"
import { bind } from "@react-rxjs/core"
import { detectAddressEncoding, encodeAnyAddress, normalizeAddress } from "@talismn/crypto"
import { useGlobalOpenClose } from "@ui/hooks/useGlobalOpenClose"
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
  const accounts = useAccounts("all-except-contacts")

  const open = useCallback(
    (opts: CopyAddressWizardInputs = {}) => {
      const silt = accounts.find(
        (account) => isSiltAccount(account) && account.address === opts.address
      )
      if (silt) {
        const showQr = () => {
          void api.dashboardOpen(
            siltSection("receive", new URLSearchParams({ account: silt.address }))
          )
        }
        if (opts.qr) showQr()
        else copyAddress(silt.address, showQr)
        return
      }
      // skip wizard if we have all information we need, unless qr is explicitely requested
      if (opts?.address && !opts.qr) {
        const onQrClick = opts && opts.qr !== false ? () => open({ ...opts, qr: true }) : undefined

        if (!opts.address) return

        const chain = opts.networkId ? chainsMap[opts.networkId] : null

        const addressEncoding = detectAddressEncoding(opts.address)

        switch (addressEncoding) {
          case "ss58": {
            // `chainId === null` is valid and means we want to display the substrate (generic) format
            if (opts.networkId === null || chain) {
              copyAddress(encodeAnyAddress(opts.address, { ss58Format: chain?.prefix }), onQrClick)
              return
            }
            break
          }
          case "ethereum":
          case "base58solana": {
            copyAddress(normalizeAddress(opts.address), onQrClick)
            return
          }
        }
      }

      // display the wizard
      setCopyAddressInputs(opts)
      innerOpen()
    },
    [accounts, chainsMap, innerOpen]
  )

  return {
    isOpen,
    open,
    close,
    inputs,
  }
}
