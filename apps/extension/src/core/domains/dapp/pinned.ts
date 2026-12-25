// SPDX-License-Identifier: GPL-3.0-or-later
// Which of a site's calls may be signed on the chain the wallet is on now (4.5.0, W7 W45-2). On
// Silt mainnet, only calls whose shape (callShape.ts) is one W7 reviewed; elsewhere (testnet,
// local) every call in the site table, as before.
import { callShapes } from "@common/callShape"
import { loadSiltCore } from "@common/siltCore"
import { REVIEWED_SHAPES } from "@common/siltReviewedShapes"
import { SiltClient } from "../../../ui/silt/chain/client"

let cache: { key: string; registry: Promise<string> } | undefined

/**
 * The chain's type registry (JSON), from the runtime at `spec`. One spec has one metadata, so it is
 * kept per endpoint, genesis and spec.
 */
export async function registryOn(endpoint: string, genesis: string, spec: number) {
  const key = `${endpoint}|${genesis}|${spec}`
  if (cache?.key !== key) {
    const registry = (async () => {
      const client = new SiltClient(endpoint, await loadSiltCore())
      try {
        const rt = await client.runtime()
        // the runtime the registry comes from must be the one the check was asked about
        if (rt.specVersion !== spec) throw new Error("The chain was upgraded just now. Try again.")
        return rt.registryJson()
      } finally {
        client.close()
      }
    })()
    cache = { key, registry }
    registry.catch(() => {
      if (cache?.registry === registry) cache = undefined
    })
  }
  return cache.registry
}

/** The chain's shapes for every call in the reviewed table. */
const shapesOn = async (endpoint: string, genesis: string, spec: number) =>
  callShapes(await registryOn(endpoint, genesis, spec), Object.keys(REVIEWED_SHAPES))

/** The subset of `names` a site may have signed on this chain. */
export async function signableCalls(
  net: { mainnet: boolean; endpoint: string; genesisHash: string; specVersion: number },
  names: string[]
): Promise<string[]> {
  if (!net.mainnet) return names
  const shapes = await shapesOn(net.endpoint, net.genesisHash, net.specVersion)
  return names.filter((n) => {
    const shape = shapes[n]
    return !!shape && (REVIEWED_SHAPES[n] ?? []).includes(shape)
  })
}

export const CHANGED_CALL_TEXT =
  "This call changed in a Silt upgrade. Silt Wallet signs it for websites again once the new version has been reviewed."
