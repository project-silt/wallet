// SPDX-License-Identifier: GPL-3.0-or-later
import type { SendResult } from "@ui/silt/submit"
import { type FC, useState } from "react"
import { useTranslation } from "react-i18next"

import { BITTENSOR_NETWORK_ID } from "../subnets/constants"

/** siltcli's names for the public networks. For another one the user gives its address. */
const SILTCLI_NETWORKS: Record<string, string | undefined> = {
  testnet: "silt-testnet",
  mainnet: "silt-mainnet",
}

/** The new subnet's number, from the registration's own event. */
export const registeredNetuid = (result: SendResult | undefined): number | undefined => {
  if (result?.status !== "in-block") return undefined
  const added = result.outcome.events.find(
    (e) => e.pallet === "SubtensorModule" && e.name === "NetworkAdded"
  )
  const [netuid] = Object.values((added?.fields ?? {}) as Record<string, unknown>)
  return netuid === undefined ? undefined : Number(netuid)
}

/**
 * A registered subnet does nothing until its owner sends start_call, which this wallet doesn't
 * offer. Said before paying, and again once it is registered.
 */
export const SubnetStartNotice: FC<{ netuid?: number; isRegistered?: boolean }> = ({
  netuid,
  isRegistered,
}) => {
  const { t } = useTranslation()
  // the network it was opened on: a review that stopped keeps saying what it said
  const [networkId] = useState(() => BITTENSOR_NETWORK_ID)
  const network = SILTCLI_NETWORKS[networkId] ?? t("<your node's address>")
  const command = `siltcli hparams start --netuid ${netuid ?? t("<its number>")} --network ${network}`

  return (
    <div className="flex flex-col gap-3 text-left text-xs" data-testid="subnet-start-notice">
      <div className="text-alert-warn">
        {isRegistered
          ? t("Your subnet is registered but not started, and this wallet can't start it yet.")
          : t("This only registers the subnet. It doesn't start it, and this wallet can't yet.")}
      </div>
      <div>
        {t(
          "Until its owner starts it, nobody can stake on it and it earns no emission. The SILT you burn isn't refunded, even if it is never started."
        )}
      </div>
      <div>
        {t("To start it, use siltcli with the account that owns the subnet:")}
        <div className="wrap-anywhere mt-2 select-text rounded-xs bg-grey-900 p-3 font-mono text-body">
          {command}
        </div>
      </div>
    </div>
  )
}
