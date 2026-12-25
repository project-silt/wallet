import { bind } from "@react-rxjs/core"
import type { Loadable } from "@talismn/util"
import { toBig } from "@ui/silt/chain/units"
import { validatorNames, validatorText } from "@ui/silt/chain/validatorNames"
import { LIVE } from "@ui/silt/live"
import { pollChain, siltConnection$, siltNetwork$ } from "@ui/silt/streams"
import { keyBy } from "lodash-es"
import { map, shareReplay, tap } from "rxjs"

import { debugObservable } from "./util/debugObservable"

export type BittensorValidator = {
  hotkey: string
  name: string | null
  /** what it is called: the name, with an address where the name isn't the only one of its kind */
  label: string
  /** alpha staked to it, in grains, by subnet */
  stakeByNetuid: Record<number, bigint>
}

/**
 * The network whose subnets are shown: the one in use. A live binding, set before the app renders
 * (src/ui/index.tsx waits for it and starts over when the network changes).
 */
export let BITTENSOR_NETWORK_ID: string = "testnet"

export const [useSiltNetwork, currentNetwork$] = bind(
  siltNetwork$.pipe(
    tap((network) => {
      BITTENSOR_NETWORK_ID = network.id
    })
  )
)

export const [useSiltConnection] = bind(siltConnection$, { status: "loading" })

/** The hotkeys alpha is staked to, with the name their owner set on chain (null: none). */
const bittensorValidatorsRaw$ = pollChain(async ({ client }): Promise<BittensorValidator[]> => {
  const rows = await client.storageMap<unknown>("SubtensorModule", "TotalHotkeyAlpha")
  const stakes: Record<string, Record<number, bigint>> = {}
  for (const [key, value] of rows) {
    const [hotkey, netuid] = key as [string, number]
    stakes[hotkey] ??= {}
    stakes[hotkey][Number(netuid)] = toBig(value)
  }
  // a name that can't be read is left out: the stakes still count
  const names = await validatorNames(client, Object.keys(stakes), "hotkey").catch(() => undefined)
  return Object.entries(stakes).map(([hotkey, stakeByNetuid]) => ({
    hotkey,
    name: names?.[hotkey]?.name ?? null,
    label: validatorText(hotkey, names?.[hotkey]),
    stakeByNetuid,
  }))
}, LIVE.figures).pipe(
  debugObservable("bittensorValidatorsRaw$", true),
  shareReplay({ bufferSize: 1, refCount: true })
)

const [useBittensorValidators, _bittensorValidators$] = bind(bittensorValidatorsRaw$, {
  status: "loading",
  data: [],
})

const [useBittensorValidatorsMap, bittensorValidatorsMap$] = bind(
  bittensorValidatorsRaw$.pipe(
    map((loadable) => ({
      status: loadable.status,
      data: keyBy(loadable.data ?? [], (v) => v.hotkey),
    }))
  ),
  { status: "loading", data: {} }
)

const [useBittensorValidator, _getBittensorValidator$] = bind(
  (address: string | null | undefined) =>
    bittensorValidatorsMap$.pipe(
      map((loadable) => {
        if (!address)
          return { status: loadable.status, data: null } as Loadable<BittensorValidator | null>
        return {
          status: loadable.status,
          data: loadable.data[address] ?? null,
        } as Loadable<BittensorValidator | null>
      })
    ),
  { status: "loading", data: null }
)

const [useBittensorNetworkIds, bittensorNetworkIds$] = bind(
  siltNetwork$.pipe(map((network) => [network.id as string])),
  []
)

const [_useIsBittensorNetwork, _isBittensorNetwork$] = bind(
  (networkId: string | null | undefined) =>
    bittensorNetworkIds$.pipe(
      map((networkIds) => (networkId ? networkIds.includes(networkId) : false))
    ),
  false
)

export {
  useBittensorNetworkIds,
  useBittensorValidator,
  useBittensorValidators,
  useBittensorValidatorsMap,
}
