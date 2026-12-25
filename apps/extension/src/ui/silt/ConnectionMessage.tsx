// SPDX-License-Identifier: GPL-3.0-or-later

import { useBalancesError } from "@ui/state/balances"
import { useSiltConnection, useSiltNetwork } from "@ui/state/bittensor"
import type { FC } from "react"
import { useTranslation } from "react-i18next"
import { CONNECTING } from "./settings"

/**
 * Shown in place of a portfolio while the network hasn't answered. On mainnet it is always the
 * same plain "Connecting to Silt…", whether mainnet isn't there yet or is out for a while (Lee,
 * 4.4): the wallet goes on by itself once the chain with the pinned genesis hash answers. A node
 * the user chose says what is wrong with it.
 */
export const ConnectionMessage: FC<{ className: string }> = ({ className }) => {
  const { t } = useTranslation()
  const network = useSiltNetwork()
  const connection = useSiltConnection()
  const balancesError = useBalancesError()
  const error = connection.status === "error" ? connection.error.message : balancesError

  return (
    <div className={className} data-testid="connection-message">
      {network.id !== "mainnet" && error && error !== CONNECTING ? (
        <>
          <div>
            {t("Can't read {{name}}. Your balances are unknown until it answers.", {
              name: network.name,
            })}
          </div>
          <div className="text-alert-warn text-sm">{error}</div>
        </>
      ) : (
        <div>{t(CONNECTING)}</div>
      )}
    </div>
  )
}
