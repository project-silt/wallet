// SPDX-License-Identifier: GPL-3.0-or-later
import type { FC, ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

export const SmallLink: FC<{ to: string; children: ReactNode }> = ({ to, children }) => (
  <Link to={to} className="text-body-secondary text-xs underline hover:text-body">
    {children}
  </Link>
)

// The mining page's key-file steps (W2) and the wallet link to them come once the siltcli
// command and this wallet are both released (Lee, Dec 15): until then no link here.

/** Miners with no recovery words: a command-line key file, made into a backup file first. */
export const KeyFileLink = () => {
  const { t } = useTranslation()
  return (
    <Link
      to="/accounts/add/json?from=cli"
      className="text-body text-sm underline hover:text-primary"
      data-testid="key-file-link"
    >
      {t("Mined with the command line? Use your key file.")}
    </Link>
  )
}

// 4.4.3: "Have SILT from mining?" is now the Mining account choice (ImportChoice, the Add
// account menu); ImportedEmptyHint links to it directly.
