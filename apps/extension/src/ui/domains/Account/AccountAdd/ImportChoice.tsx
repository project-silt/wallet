// SPDX-License-Identifier: GPL-3.0-or-later
import { IMPORT_CHOICES, IMPORT_ROUTES, type ImportKind } from "@ui/silt/importChoice"
import { cn } from "@ui/util/cn"
import type { FC } from "react"
import { useTranslation } from "react-i18next"
import { Link, useNavigate } from "react-router-dom"

/**
 * The top of the import screen (4.4.3): recovery words or a mining account, each saying who it
 * is for, and the watch-only way in below. Switching opens the other form empty: typed words are
 * never carried from one to the other (Lee, Dec 13).
 */
export const ImportChoice: FC<{ selected: ImportKind }> = ({ selected }) => {
  const { t } = useTranslation()
  const navigate = useNavigate()

  return (
    <div className="flex flex-col gap-4" data-testid="import-choice">
      <div className="grid grid-cols-2 gap-6" role="radiogroup" aria-label={t("What to import")}>
        {IMPORT_CHOICES.map(({ kind, title, who }) => {
          const isSelected = kind === selected
          return (
            // biome-ignore lint/a11y/useSemanticElements: a card, not a bare radio input
            <button
              key={kind}
              type="button"
              role="radio"
              aria-checked={isSelected}
              data-testid={`import-choice-${kind}`}
              onClick={() => !isSelected && navigate(IMPORT_ROUTES[kind])}
              className={cn(
                "flex flex-col items-start gap-2 rounded border p-8 text-left",
                isSelected
                  ? "border-primary bg-white/10"
                  : "border-grey-750 bg-white/5 hover:bg-white/10 focus:bg-white/10"
              )}
            >
              <span className="flex items-center gap-4 font-bold text-base text-body">
                <span
                  aria-hidden
                  className={cn(
                    "inline-block size-6 shrink-0 rounded-full border-2",
                    isSelected ? "border-primary bg-primary" : "border-body-secondary"
                  )}
                />
                {t(title)}
              </span>
              <span className="text-body-secondary text-xs">{t(who)}</span>
            </button>
          )
        })}
      </div>
      <div className="text-right text-xs">
        <Link
          to={IMPORT_ROUTES.watch}
          className="text-body-secondary underline hover:text-body"
          data-testid="import-choice-watch"
        >
          {t("Just watch an address")}
        </Link>
      </div>
    </div>
  )
}
