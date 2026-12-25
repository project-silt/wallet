// SPDX-License-Identifier: GPL-3.0-or-later
import { useBittensorBondModal } from "@ui/domains/Staking/Bittensor/hooks/useBittensorBondModal"
import { BittensorValidatorPicker } from "@ui/domains/TaoDashboard/subnet/swap/BittensorValidatorPicker"
import type { FC } from "react"
import { BITTENSOR_NETWORK_ID } from "../../../subnets/constants"

/** The subnet's hotkeys, with stake or registered. Choosing one opens the staking form with it. */
export const TabValidators: FC<{ netuid: number }> = ({ netuid }) => {
  const { open } = useBittensorBondModal()

  return (
    <div className="@max-[1100px]/subnet:h-120 h-260 max-h-full w-full overflow-hidden rounded-lg bg-grey-850 pt-12">
      <BittensorValidatorPicker
        networkId={BITTENSOR_NETWORK_ID}
        netuid={netuid}
        hotkey={null}
        showOwner={false}
        onSelect={(hotkey) =>
          open({ stakeDirection: "bond", networkId: BITTENSOR_NETWORK_ID, netuid, hotkey })
        }
      />
    </div>
  )
}
