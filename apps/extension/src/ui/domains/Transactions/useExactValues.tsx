import type { Description } from "@ui/silt/chain/describe"
import type { SiltReview } from "@ui/silt/useSiltReview"
import { useState } from "react"
import { useTranslation } from "react-i18next"

const textOf = (d: Description) => [d.title, ...d.lines.flat(), ...d.notes].join("\n")

/**
 * A review shows at most four decimals. Where that leaves digits out, a line under it shows every
 * digit that is signed, in place: not only to a mouse, as a tooltip would (W7, 4.3.2).
 */
export const useExactValues = ({ description, exact }: SiltReview) => {
  const { t } = useTranslation()
  const [isExact, setIsExact] = useState(false)
  const differs = !!description && !!exact && textOf(description) !== textOf(exact)

  return {
    shown: differs && isExact ? exact : description,
    toggle: differs ? (
      <button
        type="button"
        aria-pressed={isExact}
        className="self-start text-body-secondary text-xs underline underline-offset-2 hover:text-body"
        onClick={() => setIsExact((v) => !v)}
        data-testid="review-exact"
      >
        {isExact ? t("Show rounded values") : t("Show exact values")}
      </button>
    ) : null,
  }
}
