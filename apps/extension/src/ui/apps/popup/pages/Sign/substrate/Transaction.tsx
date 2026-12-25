import {
  PopupContent,
  PopupFooter,
  PopupHeader,
  PopupLayout,
} from "@ui/apps/popup/Layout/PopupLayout"
import { AppPill } from "@ui/components/AppPill"
import { usePolkadotSigningRequest } from "@ui/domains/Sign/SignRequestContext"
import { SubSignBody } from "@ui/domains/Sign/Substrate/SubSignBody"
import { SendResultProgress } from "@ui/domains/Transactions/TxProgress"
import { UnknownRecipientDrawer } from "@ui/domains/Transactions/UnknownRecipientDrawer"
import { useSeenEnd } from "@ui/silt/useSeenEnd"
import { type FC, useRef } from "react"

import { SignNetworkLogo } from "../SignNetworkLogo"
import { FooterContent } from "./FooterContent"

export const PolkadotSignTransactionRequest: FC = () => {
  const { url, request, chain, review, ordersShown, hash, reject, onDone, refused } =
    usePolkadotSigningRequest()

  // A site wrote this request: its details must have been seen to the end before it is approved.
  const refEnd = useRef<HTMLDivElement>(null)
  // What comes late makes the details longer, so the end has to be seen again.
  const seenEnd = useSeenEnd(refEnd, review.canSubmit && ordersShown)

  return (
    <PopupLayout>
      <PopupHeader right={<SignNetworkLogo network={chain} />}>
        <AppPill url={url} />
      </PopupHeader>

      <PopupContent wholeRows className="grow-0">
        <div className="text-center text-body-secondary">
          <SubSignBody />
          <div ref={refEnd} aria-hidden className="h-px" />
        </div>
      </PopupContent>
      <PopupFooter className="flex grow animate-fade-in flex-col pt-8">
        <FooterContent seenEnd={seenEnd} />
      </PopupFooter>
      <UnknownRecipientDrawer
        addresses={review.unconfirmed}
        isOpen={!!review.unconfirmed.length && !refused}
        containerId="main"
        onBack={reject}
        onContinue={review.confirmRecipients}
      />
      {hash && (
        <div className="absolute inset-0 z-20 size-full bg-black px-12 py-8">
          <SendResultProgress
            account={request.address}
            hash={hash}
            result={review.result}
            onClose={onDone}
          />
        </div>
      )}
    </PopupLayout>
  )
}
