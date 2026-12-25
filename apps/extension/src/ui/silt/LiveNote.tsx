// SPDX-License-Identifier: GPL-3.0-or-later
import { cn } from "@ui/util/cn"
import { type FC, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { STALE, TRY_AGAIN, UPDATING, UPDATING_AFTER } from "./live"

export type LiveRead = { refreshing: boolean; stale: boolean; retry?: () => void }

/**
 * A small line under a screen's numbers for a read that is slow or failing (siltapp ReadNote).
 * The numbers stay on screen the whole time: "Updating…" shows only when a refresh takes more than
 * 1.5 s, and a refresh that failed says so, with "Try again".
 */
export const LiveNote: FC<{ read: LiveRead; className?: string }> = ({ read, className }) => {
  const { t } = useTranslation()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!read.refreshing) {
      setSlow(false)
      return
    }
    const timer = setTimeout(() => setSlow(true), UPDATING_AFTER)
    return () => clearTimeout(timer)
  }, [read.refreshing])
  if (read.stale)
    return (
      <p
        role="status"
        data-testid="live-note"
        className={cn("text-body-secondary text-xs", className)}
      >
        {t(STALE)}{" "}
        {read.retry && (
          <button type="button" className="underline underline-offset-4" onClick={read.retry}>
            {t(TRY_AGAIN)}
          </button>
        )}
      </p>
    )
  if (slow)
    return (
      <p
        role="status"
        data-testid="live-note"
        className={cn("text-body-secondary text-xs", className)}
      >
        {t(UPDATING)}
      </p>
    )
  return null
}
