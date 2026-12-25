// SPDX-License-Identifier: GPL-3.0-or-later
import { XIcon } from "@talismn/icons"
import { api } from "@ui/api"
import { IconButton } from "@ui/components/IconButton"
import { usePortfolioNavigation } from "@ui/domains/Portfolio/usePortfolioNavigation"
import { isEarlier } from "@ui/silt/earlierAccount"
import { useStorage } from "@ui/silt/hooks"
import { forgetImported, IMPORTED_KEY, readImported } from "@ui/silt/importedEmpty"
import { useAccounts } from "@ui/state/accounts"
import { useEmptyAddresses } from "@ui/state/balances"
import { closeIfEmbeddedPopup } from "@ui/util/closeIfEmbeddedPopup"
import { cn } from "@ui/util/cn"
import { IS_POPUP } from "@ui/util/constants"
import { useCallback } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

/**
 * One line for someone who imported recovery words and sees 0 SILT (Lee, Dec 14). Most are new to
 * Silt, so it only asks. Gone once anything on the screen holds something, a mining account is in
 * the wallet, or it is closed.
 */
export const ImportedEmptyHint = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const imported = useStorage(IMPORTED_KEY, readImported)
  const empty = useEmptyAddresses()
  const hasMined = useAccounts("owned").some(isEarlier)
  const { selectedAccounts: shown } = usePortfolioNavigation()

  const open = useCallback(() => {
    const path = "/accounts/add/mined"
    if (IS_POPUP) api.dashboardOpen(path)
    else navigate(path)
    closeIfEmbeddedPopup()
  }, [navigate])

  if (
    hasMined ||
    !shown.some((a) => imported?.includes(a.address)) ||
    !shown.every((a) => empty.includes(a.address))
  )
    return null

  return (
    <div
      className={cn(
        "flex w-full shrink-0 items-center justify-between gap-4 text-body-secondary",
        IS_POPUP ? "text-xs" : "text-sm"
      )}
      data-testid="imported-empty"
    >
      <div>
        {t("Seeing 0 SILT? If you mined SILT, it's in your mining account.")}{" "}
        <button type="button" className="underline hover:text-body" onClick={open}>
          {t("Add your mining account")}
        </button>
        .
      </div>
      <IconButton aria-label={t("Close")} className="shrink-0 text-sm" onClick={forgetImported}>
        <XIcon />
      </IconButton>
    </div>
  )
}
