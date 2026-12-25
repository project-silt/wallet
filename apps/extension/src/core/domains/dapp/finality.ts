// SPDX-License-Identifier: GPL-3.0-or-later
// What became of a transaction on the final chain. A block can be replaced by another at the same
// height; the transaction is then usually in the new one, so a replaced block alone says nothing
// about it (audit SD-1).
import { loadSiltCore } from "@common/siltCore"
import { blake2b } from "@noble/hashes/blake2.js"
import { fromHex, SiltClient, type TxOutcome, toHex } from "../../../ui/silt/chain/client"
import { assertUsable, readNetwork } from "../../../ui/silt/settings"

/** Transactions can be in a block for this many blocks (chain/tx.ts). */
const ERA = 64

/** The blocks it can be in: known from its note, or from a block it was seen in. */
export type Range = { first: number; last: number; seenIn?: number }
export const around = (blockNumber: number): Range => ({
  first: Math.max(1, blockNumber - ERA),
  last: blockNumber + ERA,
  seenIn: blockNumber,
})
const HOUR = 60 * 60_000

type Wanted = {
  genesis: string
  txHash: string
  range: Range
  isWanted: () => boolean
  pause?: number
  /**
   * Called once, as soon as it is seen to go through in a block that isn't final yet. That block
   * can still be replaced: the last word is what this returns (audit SD-1).
   */
  onSeen?: (outcome: TxOutcome) => void
}

/**
 * Its outcome in a final block, or "absent" once every block it could be in is final, was read
 * and doesn't hold it. Keeps looking until then, also when the wallet is on another network for a
 * while (audit SD-10). Undefined only when nobody wants to know any more.
 */
export async function followToFinal({
  genesis,
  txHash,
  range: { first, last, seenIn },
  isWanted,
  pause = 3000,
  onSeen,
}: Wanted): Promise<{ outcome: TxOutcome } | "absent" | undefined> {
  const core = await loadSiltCore()
  let client: SiltClient | undefined
  let endpoint = ""
  /** final blocks that were read and don't hold it */
  const without = new Set<number>()
  /** blocks not final yet that were read and don't hold it, by hash */
  const notIn = new Set<string>()
  let seen = !onSeen
  const began = Date.now()
  /** Whether it went through in a block above the final one; tells onSeen once if so. */
  const seenAbove = async (c: SiltClient, finalized: number) => {
    try {
      const head = await c.call<{ number: string }>("chain_getHeader", [])
      const best = Math.min(Number.parseInt(head.number, 16), last)
      for (let n = Math.max(first, finalized + 1); n <= best; n++) {
        const hash = await c.call<`0x${string}` | null>("chain_getBlockHash", [n])
        if (!hash || notIn.has(hash)) continue
        const block = await c.call<{ block: { extrinsics: `0x${string}`[] } } | null>(
          "chain_getBlock",
          [hash]
        )
        if (!block) continue
        const xt = block.block.extrinsics.find(
          (x) => toHex(blake2b(fromHex(x), { dkLen: 32 })) === txHash
        )
        if (!xt) {
          notIn.add(hash)
          continue
        }
        const outcome = await c.outcomeIn(hash, xt, txHash as `0x${string}`)
        // A failure in a block that isn't final yet isn't the last word: say nothing until then.
        if (!outcome.ok) return false
        if (isWanted()) onSeen?.(outcome)
        return true
      }
    } catch {
      // Not read: the final chain still says how it went.
    }
    return false
  }
  try {
    while (isWanted()) {
      try {
        const network = await readNetwork()
        assertUsable(network)
        if (!client || network.endpoint !== endpoint) {
          client?.close()
          endpoint = network.endpoint
          client = new SiltClient(endpoint, core)
        }
        if ((await client.genesisHash()).toLowerCase() !== genesis.toLowerCase())
          throw new Error("The wallet is on another network")
        const finalized = await client.finalizedNumber()
        const end = Math.min(finalized, last)
        // The block it was seen in first, then the rest.
        const numbers = seenIn === undefined ? [] : [seenIn]
        for (let n = first; n <= last; n++) if (n !== seenIn) numbers.push(n)
        if (finalized >= (seenIn ?? first))
          for (const n of numbers) {
            if (n > end || without.has(n)) continue
            const hash = await client.call<`0x${string}` | null>("chain_getBlockHash", [n])
            const block =
              hash &&
              (await client.call<{ block: { extrinsics: `0x${string}`[] } } | null>(
                "chain_getBlock",
                [hash]
              ))
            if (!block) continue
            const xt = block.block.extrinsics.find(
              (x) => toHex(blake2b(fromHex(x), { dkLen: 32 })) === txHash
            )
            if (xt) return { outcome: await client.outcomeIn(hash, xt, txHash as `0x${string}`) }
            without.add(n)
          }
        if (without.size === last - first + 1) return "absent"
        if (!seen) seen = await seenAbove(client, finalized)
      } catch {
        // Not read: look again.
      }
      const wait = Date.now() - began < HOUR ? pause : 20 * pause
      await new Promise((r) => setTimeout(r, wait))
    }
    return undefined
  } finally {
    client?.close()
  }
}
