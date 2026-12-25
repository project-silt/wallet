// SPDX-License-Identifier: GPL-3.0-or-later
import { SignAlertMessage } from "@ui/domains/Sign/SignAlertMessage"
import { type EarlierUse, earlierText, isEarlier, useEarlierUse } from "@ui/silt/earlierAccount"
import { useAccounts } from "@ui/state/accounts"
import { IS_POPUP } from "@ui/util/constants"
import type { FC, ReactNode } from "react"
import { useTranslation } from "react-i18next"

/** Whether an earlier account can be used, in a box. Nothing for one that can. */
export const EarlierAccountMessage: FC<{
  use: EarlierUse | undefined
  /** what to do about it, for one that can't */
  advice?: ReactNode
  className?: string
}> = ({ use, advice, className }) => {
  const { t } = useTranslation()
  const text = earlierText(use)
  if (!text) return null
  return (
    <div data-testid={`earlier-${use?.state}`} className={className}>
      <SignAlertMessage type={use?.state === "elsewhere" ? "warning" : "error"} iconSize="lg">
        <p>{t(text)}</p>
        {use?.state === "lost" && advice && <p className="mt-4">{advice}</p>}
      </SignAlertMessage>
    </div>
  )
}

/** The wallet's earlier accounts that can't be used on mainnet, by name (audit WA-1). */
export const LostAccountsNotice: FC<{ address?: string }> = ({ address }) => {
  const { t } = useTranslation()
  const earlier = useAccounts("owned").filter(
    (a) => isEarlier(a) && (!address || a.address === address)
  )
  const uses = useEarlierUse(earlier.map((a) => a.address))
  const lost = earlier.filter((a) => uses[a.address]?.state === "lost")
  if (!lost.length) return null
  return (
    <div data-testid="lost-accounts" className="shrink-0">
      <SignAlertMessage
        type="error"
        iconSize="lg"
        textClassName={IS_POPUP ? "text-sm" : "text-base"}
      >
        <div className="font-bold">
          {t("Don't use for SILT: {{names}}", { names: lost.map((a) => a.name).join(", ") })}
        </div>
        <p>{t(earlierText({ state: "lost" }) as string)}</p>
        <p className="mt-4">
          {t(
            "The wallet keeps its key. To hold SILT, import the same recovery words under Add account, or create a new account."
          )}
        </p>
      </SignAlertMessage>
    </div>
  )
}
