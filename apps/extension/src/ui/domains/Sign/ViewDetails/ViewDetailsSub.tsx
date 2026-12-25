import { Button } from "@ui/components/Button"
import { Drawer } from "@ui/components/Drawer"
import { useOpenClose } from "@ui/hooks/useOpenClose"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

import { usePolkadotSigningRequest } from "../SignRequestContext"
import { ViewDetailsAddress } from "./ViewDetailsAddress"
import { ViewDetailsButton } from "./ViewDetailsButton"
import { ViewDetailsField } from "./ViewDetailsField"
import { ViewDetailsTxObject } from "./ViewDetailsTxObject"

export const ViewDetailsSub: FC = () => {
  const { isOpen, open, close } = useOpenClose()

  return (
    <>
      <ViewDetailsButton onClick={open} hide={isOpen} />
      <Drawer anchor="bottom" containerId="main" isOpen={isOpen} onDismiss={close}>
        <ViewDetailsContent onClose={close} />
      </Drawer>
    </>
  )
}

/** The request as the site wrote it. What is signed is described in the window itself. */
const ViewDetailsContent: FC<{
  onClose: () => void
}> = ({ onClose }) => {
  const { t } = useTranslation()
  const { chain, request } = usePolkadotSigningRequest()

  return (
    <div className="flex max-h-150 w-full flex-col gap-12 bg-grey-850 p-12">
      <div className="scrollable scrollable-700 grow overflow-y-auto overflow-x-hidden pr-4 text-left text-sm leading-10">
        <div className="text-body-secondary">{t("Details")}</div>
        <ViewDetailsAddress label={t("From")} address={request.address} network={chain} />
        <ViewDetailsField label={t("Network")}>{chain?.name ?? t("Unknown")}</ViewDetailsField>
        <ViewDetailsField label={t("Method")}>
          {request.call.pallet} : {request.call.method}
        </ViewDetailsField>
        <ViewDetailsTxObject label={t("Arguments")} obj={request.call.args} />
      </div>
      <Button className="shrink-0" onClick={onClose}>
        {t("Close")}
      </Button>
    </div>
  )
}
