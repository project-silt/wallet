import type { Address } from "@core/types/base"
import { bind } from "@react-rxjs/core"
import { useGlobalOpenClose } from "@ui/hooks/useGlobalOpenClose"
import { useCallback } from "react"
import { BehaviorSubject } from "rxjs"

const payoutAddress$ = new BehaviorSubject<Address | null>(null)
const [usePayoutAddress] = bind(payoutAddress$)

export const usePayoutModal = () => {
  const { isOpen, open: innerOpen, close } = useGlobalOpenClose("PayoutModal")
  const address = usePayoutAddress()

  const open = useCallback(
    (address: Address) => {
      payoutAddress$.next(address)
      innerOpen()
    },
    [innerOpen]
  )

  return { isOpen, address, open, close }
}
