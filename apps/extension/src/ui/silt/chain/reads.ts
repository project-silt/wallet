// SPDX-License-Identifier: GPL-3.0-or-later
// What the wallet reads from a Silt v2 node.
import { type SiltClient, toHex } from "./client"
import { toBig } from "./units"

export type SiltBalance = { free: bigint; reserved: bigint; frozen: bigint; nonce: number }

export async function siltBalance(client: SiltClient, address: string): Promise<SiltBalance> {
  const acc = await client.storage<{
    nonce: number
    data: { free: unknown; reserved: unknown; frozen: unknown }
  }>("System", "Account", [address])
  return {
    free: toBig(acc?.data.free),
    reserved: toBig(acc?.data.reserved),
    frozen: toBig(acc?.data.frozen),
    nonce: acc?.nonce ?? 0,
  }
}

/**
 * A subnet as the wallet names it, the same way siltapp does: the owner's ticker if it has one,
 * else "SN<netuid>" (`symbol`). The glyph is Subtensor's per-subnet symbol, which the first 439
 * subnets get (DESIGN.md "Subnet tickers"); it is shown beside the name, never instead of it.
 */
export type Subnet = {
  netuid: number
  /** display label and unit: the ticker, else SN<netuid> */
  symbol: string
  glyph: string
  /** owner-chosen ticker; null until the chain stores tickers (being built) */
  ticker: string | null
  name: string
}

const textOf = (v: unknown) => {
  if (typeof v === "string") return v
  if (Array.isArray(v)) return new TextDecoder().decode(Uint8Array.from(v as number[]))
  if (v instanceof Uint8Array) return new TextDecoder().decode(v)
  return ""
}

export async function subnets(client: SiltClient): Promise<Subnet[]> {
  const [added, symbols, identities] = await Promise.all([
    client.storageMap<boolean>("SubtensorModule", "NetworksAdded"),
    client.storageMap<unknown>("SubtensorModule", "TokenSymbol"),
    client.storageMap<Record<string, unknown>>("SubtensorModule", "SubnetIdentitiesV3"),
  ])
  const symbolOf = new Map(symbols.map(([k, v]) => [Number(keyOf(k)), textOf(v)]))
  const nameOf = new Map(
    identities.map(([k, v]) => [Number(keyOf(k)), textOf(v?.subnet_name ?? "")])
  )
  return added
    .filter(([, on]) => on)
    .map(([k]) => Number(keyOf(k)))
    .filter((n) => n !== 0)
    .sort((a, b) => a - b)
    .map((netuid) => {
      const ticker: string | null = null
      return {
        netuid,
        symbol: ticker ?? `SN${netuid}`,
        glyph: symbolOf.get(netuid) || "",
        ticker,
        name: nameOf.get(netuid) || `Subnet ${netuid}`,
      }
    })
}

const keyOf = (k: unknown) => (Array.isArray(k) ? k[k.length - 1] : k)

export type AlphaPosition = {
  netuid: number
  free: bigint
  /** staked alpha per validator hotkey */
  staked: { hotkey: string; amount: bigint }[]
  stakedTotal: bigint
}

/** Free and staked alpha for one account, per subnet. */
export async function alphaPositions(
  client: SiltClient,
  address: string
): Promise<AlphaPosition[]> {
  const [freeRows, stakeRows] = await Promise.all([
    client.storageMap<unknown>("SubtensorModule", "FreeAlpha", [address]),
    client
      .runtimeApi<{ hotkey: string; netuid: number; stake: unknown }[]>(
        "StakeInfoRuntimeApi",
        "get_stake_info_for_coldkey",
        [address]
      )
      .catch(() => []),
  ])
  const byNet = new Map<number, AlphaPosition>()
  const get = (netuid: number) => {
    let p = byNet.get(netuid)
    if (!p) {
      p = { netuid, free: 0n, staked: [], stakedTotal: 0n }
      byNet.set(netuid, p)
    }
    return p
  }
  for (const [k, v] of freeRows) {
    const amount = toBig(v)
    if (amount > 0n) get(Number(keyOf(k))).free = amount
  }
  for (const row of stakeRows ?? []) {
    const amount = toBig(row.stake)
    if (amount <= 0n || Number(row.netuid) === 0) continue
    const p = get(Number(row.netuid))
    p.staked.push({ hotkey: String(row.hotkey), amount })
    p.stakedTotal += amount
  }
  return [...byNet.values()].sort((a, b) => a.netuid - b.netuid)
}

export type Price = { n: number; d: number }
export type Level = { price: Price; amount: bigint; offers: number }
export type Book = { bids: Level[]; asks: Level[] }

export async function orderBook(client: SiltClient, netuid: number, depth = 12): Promise<Book> {
  const raw = await client.runtimeApi<{ bids: unknown[]; asks: unknown[] }>(
    "OrderBookRuntimeApi",
    "book",
    [netuid, depth]
  )
  const level = (l: unknown) => {
    const x = l as { price: Price; amount: unknown; offers: number }
    return { price: x.price, amount: toBig(x.amount), offers: Number(x.offers) }
  }
  return { bids: (raw?.bids ?? []).map(level), asks: (raw?.asks ?? []).map(level) }
}

export async function lastPrice(client: SiltClient, netuid: number): Promise<Price | null> {
  return (
    (await client.runtimeApi<Price | null>("OrderBookRuntimeApi", "last_price", [netuid])) ?? null
  )
}

export type Offer = {
  id: bigint
  netuid: number
  side: "Buy" | "Sell"
  amount: bigint
  price: Price
  stakeTo: string | null
}

export async function offersOf(client: SiltClient, address: string): Promise<Offer[]> {
  const raw = await client.runtimeApi<Record<string, unknown>[]>(
    "OrderBookRuntimeApi",
    "offers_of",
    [address]
  )
  return (raw ?? []).map((o) => ({
    id: toBig(o.id),
    netuid: Number(o.netuid),
    side: (typeof o.side === "string" ? o.side : Object.keys(o.side as object)[0]) as
      | "Buy"
      | "Sell",
    amount: toBig(o.amount),
    price: o.price as Price,
    stakeTo: (o.stake_to as string | null) ?? null,
  }))
}

export type MarketRules = { offerDeposit: bigint; minOffer: bigint; maxOffers: number }

export async function marketRules(client: SiltClient): Promise<MarketRules> {
  const [deposit, min, max] = await Promise.all([
    client.constant("OrderBook", "OfferDeposit"),
    client.constant("OrderBook", "MinOfferAmount"),
    client.constant("OrderBook", "MaxOffersPerAccount"),
  ])
  return { offerDeposit: toBig(deposit), minOffer: toBig(min), maxOffers: Number(max) }
}

/** Validators an account could stake to on a subnet: its registered hotkeys with stake. */
export async function subnetHotkeys(
  client: SiltClient,
  netuid: number
): Promise<{ hotkey: string; stake: bigint }[]> {
  const rows = await client.storageMap<unknown>("SubtensorModule", "TotalHotkeyAlpha")
  return rows
    .filter(([k]) => Array.isArray(k) && Number(k[1]) === netuid)
    .map(([k, v]) => ({ hotkey: String((k as unknown[])[0]), stake: toBig(v) }))
    .sort((a, b) => (b.stake > a.stake ? 1 : -1))
}

export type LegacySigning = "ready" | "disabled" | "not-migrated"

/**
 * Whether a Silt v1 (legacy) account can sign here. The runtime accepts a legacy ML-DSA-65
 * signature only while HashedAccounts is switched on, and only for accounts the v2 genesis
 * carried over: each has a permanent record in `HashedAccounts.MlDsaAccounts` whose descriptor
 * is [version 2, algorithm 11]. Other accounts would be refused (BadProof), so the wallet
 * stops before asking for a signature.
 */
export async function legacySigning(client: SiltClient, address: string): Promise<LegacySigning> {
  const rt = await client.runtime()
  const [enabled, record] = await Promise.all([
    client.storageOrDefault<boolean>("AdminUtils", "HashedAccountsEnabled").catch(() => null),
    client.call<string | null>("state_getStorage", [
      toHex(rt.storageKey("HashedAccounts", "MlDsaAccounts", [address])),
    ]),
  ])
  if (enabled !== true) return "disabled"
  return record?.startsWith("0x020b") ? "ready" : "not-migrated"
}

/** The SILT burned to register a subnet now (it doubles on use and decays). */
export async function registrationCost(client: SiltClient): Promise<bigint> {
  return toBig(
    await client.runtimeApi("SubnetRegistrationRuntimeApi", "get_network_registration_cost", [])
  )
}

/**
 * True when an SS58 address has never signed on this chain: nonce 0 and no post-quantum
 * account record. Silt v2 refuses sr25519, ed25519 and ecdsa signers, and an SS58 address
 * can't show which kind of key made it, so SILT sent to a Bittensor, Polkadot or exchange
 * address may never move again (audit W-M3). A new Silt account that hasn't sent anything
 * yet also matches, so this is a warning, not a refusal.
 */
export async function neverSigned(client: SiltClient, address: string): Promise<boolean> {
  const rt = await client.runtime()
  const [nonce, record] = await Promise.all([
    client.nonce(address),
    client.call<string | null>("state_getStorage", [
      toHex(rt.storageKey("HashedAccounts", "MlDsaAccounts", [address])),
    ]),
  ])
  return nonce === 0 && !record
}
