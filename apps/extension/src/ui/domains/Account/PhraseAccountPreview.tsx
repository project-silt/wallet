// SPDX-License-Identifier: GPL-3.0-or-later
import { formatAmount } from "@ui/silt/chain/units"
import { type ImportKind, previewNotes, previewState } from "@ui/silt/importChoice"
import type { PhraseAccount } from "@ui/silt/usePhraseAccount"
import { useSiltNetwork } from "@ui/state/bittensor"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

import { AccountIcon } from "./AccountIcon"
import { EarlierAccountMessage } from "./EarlierAccountNotice"

/**
 * The account the typed words hold, and what it has, before it is imported. 4.4.3: says in plain
 * words what the number is, that importing moves nothing, and where else to look when it's empty.
 */
export const PhraseAccountPreview: FC<{ account: PhraseAccount; kind?: ImportKind }> = ({
  account,
  kind = "words",
}) => {
  const { t } = useTranslation()
  const { name: network } = useSiltNetwork()
  const { address, silt, use } = account
  const state = previewState(account)

  const onChain =
    state === "looking"
      ? t("Looking it up…")
      : state === "unknown"
        ? t("Couldn't be looked up")
        : state === "unused"
          ? t("Not used on {{network}}", { network })
          : t("{{amount}} SILT on {{network}}", { amount: formatAmount(silt ?? 0n), network })

  return (
    <div className="flex flex-col gap-6" data-testid="phrase-account">
      <div className="flex items-center gap-6 rounded border border-body-secondary/20 bg-field p-6">
        <AccountIcon className="shrink-0 text-xl" address={address} />
        <div className="flex min-w-0 grow flex-col gap-2 text-xs">
          <div className="break-all font-mono text-body">{address}</div>
          <div className="text-body-secondary" data-testid="phrase-account-balance">
            {onChain}
          </div>
        </div>
      </div>
      <div
        className="flex flex-col gap-2 text-body-secondary text-xs"
        data-testid="phrase-account-note"
      >
        {previewNotes(kind, state).map((note) => (
          <p key={note}>{t(note, { network })}</p>
        ))}
      </div>
      <EarlierAccountMessage
        use={use}
        advice={t(
          "If you import it anyway, the wallet only keeps its key. To hold SILT, go back and import your recovery words the usual way."
        )}
      />
    </div>
  )
}
