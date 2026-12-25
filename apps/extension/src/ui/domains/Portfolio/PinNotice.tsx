import { IS_FIREFOX } from "@common/constants"
import { XIcon } from "@talismn/icons"
import { IconButton } from "@ui/components/IconButton"
import { type FC, useCallback, useState } from "react"
import { useTranslation } from "react-i18next"
import { useSearchParams } from "react-router-dom"

/**
 * Shown once, right after the first account was made. It is part of the page, above the tokens, so
 * it never covers anything.
 */
export const PinNotice: FC = () => {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [isOpen, setIsOpen] = useState(() => searchParams.get("onboarded") !== null && !IS_FIREFOX)

  const handleClose = useCallback(() => {
    setIsOpen(false)
    setSearchParams((params) => {
      params.delete("onboarded")
      return params
    })
  }, [setSearchParams])

  if (!isOpen) return null

  return (
    <div
      className="flex w-full items-center gap-6 rounded bg-grey-850 px-8 py-6"
      data-testid="pin-notice"
    >
      <img src="/favicon.svg" width="28" height="28" alt="" />
      <div className="flex min-w-0 grow flex-col gap-1">
        <div className="font-bold text-body">{t("Pin Silt Wallet")}</div>
        <div className="text-body-secondary text-sm">
          {t("Click the puzzle icon in the toolbar, then the pin.")}
        </div>
      </div>
      <IconButton aria-label={t("Close")} className="shrink-0" onClick={handleClose}>
        <XIcon />
      </IconButton>
    </div>
  )
}
