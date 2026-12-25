import { toBig } from "@ui/silt/chain/units"
import { useSiltQuery } from "@ui/silt/useSiltQuery"

/**
 * The least alpha the chain takes when staking or unstaking, in grains. It is the constant the
 * chain's own check uses (DefaultMinStake is InitialMinStake). null: this chain doesn't say.
 */
export const useGetBittensorMinStake = () =>
  useSiltQuery(["minStake"], async ({ client }): Promise<bigint | null> => {
    const min = await client.constant("SubtensorModule", "InitialMinStake")
    return min === undefined || min === null ? null : toBig(min)
  })
