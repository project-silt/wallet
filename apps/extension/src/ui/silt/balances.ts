// SPDX-License-Identifier: GPL-3.0-or-later
// SILT and alpha of a list of accounts, in the shape Talisman's Balances class reads.
// Amounts stay in grains. An account that couldn't be read is missing, never 0.
import type { IBalance } from "@talismn/balances"
import { subDTaoTokenId, subNativeTokenId } from "@talismn/chaindata-provider"
import { alphaPositions, lastPrice, reservedParts, siltBalance, siltHeld } from "./chain/reads"
import type { SiltConnection } from "./streams"

/** SILT per alpha, scaled by 1e9, from the last trade. Undefined: never traded, price unknown. */
export const scaledPrice = (price: { n: number; d: number } | null): bigint | undefined =>
  price?.d ? (BigInt(price.n) * 1_000_000_000n) / BigInt(price.d) : undefined

async function accountBalances(
  { client, network }: SiltConnection,
  address: string,
  priceOf: (netuid: number) => Promise<string | undefined>
): Promise<IBalance[]> {
  const [silt, held, positions] = await Promise.all([
    siltBalance(client, address),
    // only says what reserved SILT is for: without it the account still shows, as before (W7, BH-1)
    siltHeld(client, address).catch(() => ({ staked: 0n, orders: 0n })),
    alphaPositions(client, address),
  ])
  const base = { address, networkId: network.id, status: "live" as const }
  const out: IBalance[] = [
    {
      ...base,
      source: "substrate-native",
      tokenId: subNativeTokenId(network.id),
      values: [
        { type: "free", label: "free", amount: silt.free.toString() },
        ...reservedParts(silt.reserved, held).map(({ label, amount }) => ({
          type: "reserved" as const,
          label,
          amount: amount.toString(),
        })),
        // "Locked": only what is frozen beyond what is held (staked, in orders), as Send Max counts
        // it (maxSend.ts), so staked SILT isn't counted twice
        {
          type: "locked",
          label: "frozen",
          amount: (silt.frozen > silt.reserved ? silt.frozen - silt.reserved : 0n).toString(),
        },
      ],
    },
  ]
  for (const p of positions) {
    const meta = { scaledAlphaPrice: await priceOf(p.netuid) }
    out.push({
      ...base,
      source: "substrate-dtao",
      tokenId: subDTaoTokenId(network.id, p.netuid),
      values: [{ type: "free", label: "free", amount: p.free.toString(), meta }],
    })
    // Staked alpha has to be unstaked before it can be sent, so it isn't "free".
    for (const s of p.staked)
      out.push({
        ...base,
        source: "substrate-dtao",
        tokenId: subDTaoTokenId(network.id, p.netuid, s.hotkey),
        values: [
          { type: "free", label: "free", amount: "0", meta },
          { type: "reserved", label: "staked", amount: s.amount.toString(), meta },
        ],
      })
  }
  return out
}

export async function readBalances(
  connection: SiltConnection,
  addresses: string[]
): Promise<IBalance[]> {
  const prices = new Map<number, Promise<string | undefined>>()
  const priceOf = (netuid: number) => {
    let p = prices.get(netuid)
    if (!p) {
      p = lastPrice(connection.client, netuid).then((v) => scaledPrice(v)?.toString())
      prices.set(netuid, p)
    }
    return p
  }
  return (await Promise.all(addresses.map((a) => accountBalances(connection, a, priceOf)))).flat()
}
