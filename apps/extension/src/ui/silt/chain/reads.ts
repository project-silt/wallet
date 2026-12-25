// SPDX-License-Identifier: GPL-3.0-or-later
// What the wallet reads from a Silt v2 node.

import { type SiltClient, toHex } from "./client"
import type { DecodedCall } from "./describe"
import { cleanName } from "./staking"
import { alphaUnit, toBig } from "./units"

export type SiltBalance = { free: bigint; reserved: bigint; frozen: bigint; nonce: number }

export async function siltBalance(client: SiltClient, address: string): Promise<SiltBalance> {
  const acc = await client.storage<{
    nonce: number
    data: { free: unknown; reserved: unknown; frozen: unknown }
  }>("System", "Account", [address])
  return {
    // No account on chain holds nothing.
    free: acc ? toBig(acc.data.free) : 0n,
    reserved: acc ? toBig(acc.data.reserved) : 0n,
    frozen: acc ? toBig(acc.data.frozen) : 0n,
    nonce: acc?.nonce ?? 0,
  }
}

/** What reserved SILT is held for: staking, or open orders and their deposits. */
export type SiltHeld = { staked: bigint; orders: bigint }

export async function siltHeld(client: SiltClient, address: string): Promise<SiltHeld> {
  const holds = await client.storage<{ id: unknown; amount: unknown }[]>("Balances", "Holds", [
    address,
  ])
  const sum = (pallet: string) =>
    (holds ?? []).reduce(
      (total, h) =>
        h.id && typeof h.id === "object" && pallet in h.id ? total + toBig(h.amount) : total,
      0n
    )
  return { staked: sum("Staking"), orders: sum("OrderBook") }
}

/** The reserved SILT by what it is held for. The parts always add up to the reserved amount. */
export function reservedParts(reserved: bigint, { staked, orders }: SiltHeld) {
  const rest = reserved - staked - orders
  // read in two different blocks: the total is right, its parts may not be
  const parts =
    rest < 0n
      ? [{ label: "reserved", amount: reserved }]
      : [
          { label: "staked", amount: staked },
          { label: "orders", amount: orders },
          { label: "reserved", amount: rest },
        ]
  const some = parts.filter((p) => p.amount > 0n)
  return some.length ? some : [{ label: "reserved", amount: 0n }]
}

/**
 * A subnet as the wallet names it: the owner's ticker if it has one, as siltapp reads it, else
 * "SN<netuid>" (`symbol`). No two subnets have the same one. The glyph is Subtensor's per-subnet symbol, which the first 439
 * subnets get (DESIGN.md "Subnet tickers"); it is shown beside the name, never instead of it.
 */
export type Subnet = {
  netuid: number
  /** what its alpha is counted in: the ticker, else "SN<netuid>" */
  symbol: string
  glyph: string
  /** chosen by the owner; null without one, or when another subnet claims the same */
  ticker: string | null
  name: string
}

const textOf = (v: unknown) => {
  if (typeof v === "string") return v
  if (Array.isArray(v)) return new TextDecoder().decode(Uint8Array.from(v as number[]))
  if (v instanceof Uint8Array) return new TextDecoder().decode(v)
  return ""
}

/** Coins people know by their letters: no subnet's alpha may be taken for one. */
const KNOWN_COINS = new Set(
  (
    "ADA APT ARB ATOM AVAX AXL BCH BNB BONK BSC BTC BUSD CBBTC CRO DAI DOGE DOT ETC ETH EUR EURC " +
    "EURT FDUSD FIL FRAX FTM GBP GRT GUSD HBAR HYPE ICP INJ JPY JUP KSM LDO LEO LINK LTC LUNA " +
    "MATIC MKR NEAR OKB OM ONDO OP PAXG PEPE POL PYUSD RENDER RETH RNDR SEI SHIB SOL STETH " +
    "STRK STX SUI TAO TIA TON TRUMP TRX TUSD UNI USD USDC USDD USDE USDG USDP USDS USDT UST " +
    "VET WBTC WETH WIF WLD WSTETH WTAO XAUT XLM XMR XRP XTZ ZEC " +
    "AVALANCHE BINANCE BITCOIN BITTENSOR CARDANO CHAINLINK COSMOS DOGECOIN ETHER ETHEREUM " +
    "LITECOIN MONERO POLKADOT POLYGON RIPPLE SOLANA STELLAR TETHER TONCOIN TRON UNISWAP USDCOIN"
  ).split(" ")
)

/**
 * Until the chain has a call for it, a ticker is `ticker=ORCA` in the `additional` field of the
 * subnet's identity. Its owner can write anything there, so it takes letters only (2 to 10), and
 * nothing that reads as SILT, as plain alpha, as a subnet's number or as a well-known coin.
 * siltapp has the same rule.
 */
export function tickerOf(additional: string): string | null {
  const found = /(?:^|[\s;,])ticker=([A-Za-z]{2,10})(?=$|[\s;,])/.exec(additional)?.[1]
  const ticker = found?.toUpperCase()
  // "SNI" and "SNO" read as SN1 and SN0
  return ticker && !/SILT|ALPHA|^SN[IOL]*$/.test(ticker) && !KNOWN_COINS.has(ticker) ? ticker : null
}

/** Letters of other scripts that look like Latin ones (W7, TK-5). The table is Siltapp's. */
const LOOKALIKES = new Map(
  [
    ["АВЕКМНОРСТХІЅЈаеорсхіѕјԁӏ", "ABEKMHOPCTXISJAEOPCXISJDL"],
    ["ΑΒΕΖΗΙΚΜΝΟΡΤΥΧονιρτυ", "ABEZHIKMNOPTYXOVIPTU"],
  ].flatMap(([from, to]) => [...from].map((c, i) => [c, to[i]] as const))
)
/** Two names that look alike fold to the same letters. */
export const fold = (text: string) =>
  [...text]
    .map((c) => LOOKALIKES.get(c) ?? c)
    .join("")
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]/gu, "")

/** Not in LOOKALIKES: next to a number they read as the letter, alone they are letters of their own */
const MORE: Record<string, string> = {
  s: "ՏՍꓢ",
  u: "ԱսυцՍ",
  b: "Ьь",
  n: "ΝИпոռꓠ",
  t: "тτꓔ",
  i: "ıɪ",
  d: "ԁժꓒ",
  e: "ҽ℮",
}

/**
 * A word in any mix of Latin letters and their look-alikes: "Subnеt" with a Cyrillic "е" is
 * "subnet" too (W7, TK-6).
 */
const inAnyLetters = (word: string) =>
  [...word]
    .map((letter) => {
      const alike = [...LOOKALIKES].filter(([, to]) => to.toLowerCase() === letter).map(([c]) => c)
      return `[${[letter, letter.toUpperCase(), ...alike, ...(MORE[letter] ?? "")].join("")}]`
    })
    .join("")
const NUMBER_WORD = `(?:SN|${inAnyLetters("subnet")}|${inAnyLetters("netuid")})`
const NUMBERED = new RegExp(
  `[\\p{P}\\p{S}\\s]*(?<![\\p{L}\\p{N}])${NUMBER_WORD}[\\s\\p{P}\\p{S}]*\\p{N}+[)\\]}]*`,
  "giu"
)

/**
 * A subnet's name is its owner's too. No control, invisible or direction characters, and no number
 * ("SN2", "Subnet 2", "netuid 2"): the wallet writes that itself (W7, TK-2). Never SILT or a coin,
 * in look-alike letters either. Siltapp has the same rules (portal/lib/subnet-names.mjs).
 */
export function cleanSubnetName(name: string): string | undefined {
  let text = name
    .normalize("NFKC")
    .replace(/[\p{C}\p{DI}\p{Zl}\p{Zp}\u2800]/gu, "")
    // letters of other scripts that look like an S or an N
    .replace(/(?<![\p{L}\p{N}])[SsЅѕՏՍꓢ][NnΝИпꓠ](?=[\s\p{P}\p{S}]*\p{N})/gu, "SN")
  // until nothing changes: taking one out can put another together ("SN SN9 2")
  for (let before = ""; before !== text; ) {
    before = text
    text = text.replace(NUMBERED, " ")
  }
  const clean = cleanName(text.replace(/·/g, "-"))
  // a subnet that names itself after SILT or a coin goes by its number (W7, TK-4)
  const word = clean && fold(clean)
  return word && (word === "SILT" || KNOWN_COINS.has(word)) ? undefined : clean
}

export async function subnets(client: SiltClient): Promise<Subnet[]> {
  const [added, symbols, identities] = await Promise.all([
    client.storageMap<boolean>("SubtensorModule", "NetworksAdded"),
    client.storageMap<unknown>("SubtensorModule", "TokenSymbol"),
    client.storageMap<Record<string, unknown>>("SubtensorModule", "SubnetIdentitiesV3"),
  ])
  const symbolOf = new Map(symbols.map(([k, v]) => [Number(keyOf(k)), textOf(v)]))
  const nameOf = new Map(
    identities.map(([k, v]) => [Number(keyOf(k)), cleanSubnetName(textOf(v?.subnet_name ?? ""))])
  )
  const tickers = new Map(
    identities.map(([k, v]) => [Number(keyOf(k)), tickerOf(textOf(v?.additional ?? ""))])
  )
  const netuids = added
    .filter(([, on]) => on)
    .map(([k]) => Number(keyOf(k)))
    .filter((n) => n !== 0)
    .sort((a, b) => a - b)
  return netuids.map((netuid) => {
    const claimed = tickers.get(netuid)
    // Two subnets with one ticker: neither gets it, so one can't be taken for the other.
    const isShared = netuids.some((n) => n !== netuid && tickers.get(n) === claimed)
    const ticker = claimed && !isShared ? claimed : null
    return {
      netuid,
      symbol: ticker ?? alphaUnit(netuid),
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
    // A failure must reach the screen: no list would read as "no staked alpha" (W7, 4.2).
    client.runtimeApi<{ hotkey: string; netuid: number; stake: unknown }[]>(
      "StakeInfoRuntimeApi",
      "get_stake_info_for_coldkey",
      [address]
    ),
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

export type Registration = {
  /** SILT burned to register a subnet now */
  cost: bigint
  /** the price never falls below this, if the runtime says */
  floor?: bigint
  /** the first block the next registration can land in; undefined before rc11 (no limit) */
  nextBlock?: number
  /** blocks between registrations, network-wide */
  cooldown?: number
}

/**
 * Subnet registration as rc11 runs it: one per 28,800 blocks across the network, and a price
 * that doubles on use and then falls. Earlier runtimes have no limit and no floor to read.
 */
export async function registration(client: SiltClient): Promise<Registration> {
  const rt = await client.runtime()
  const api = (rt.runtimeApiMap() as Record<string, Record<string, unknown>>)
    .SubnetRegistrationRuntimeApi
  const optional = async (read: () => Promise<unknown>) => {
    const v = await read().catch(() => null)
    return v === null || v === undefined ? undefined : toBig(v)
  }
  const [cost, floor, next, cooldown] = await Promise.all([
    registrationCost(client),
    optional(() => client.storageOrDefault("SubtensorModule", "NetworkBurnFloor")),
    api?.get_next_network_registration_block
      ? client.runtimeApi("SubnetRegistrationRuntimeApi", "get_next_network_registration_block")
      : undefined,
    optional(() => client.constant("SubtensorModule", "NetworkRegistrationCooldown")),
  ])
  return {
    cost,
    floor,
    nextBlock: next === undefined ? undefined : Number(toBig(next)),
    cooldown: cooldown === undefined ? undefined : Number(cooldown),
  }
}

/** Keep the chosen validator while it is still in the list, else take the first (audit AS-L1). */
export const pickHotkey = (current: string, list: { hotkey: string }[]) =>
  list.some((x) => x.hotkey === current) ? current : (list[0]?.hotkey ?? "")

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

/**
 * SubtensorModule.SiltHeightOffset: what is added to this chain's height to give the block numbers
 * people see, the same numbering as Siltapp (BH-5, Lee Dec 22; mainnet 400,000, the first Silt
 * chain's last block). A runtime without it numbers from 0. A failed read throws, so no number is
 * shown rather than a raw one.
 */
export async function heightOffset(client: SiltClient): Promise<number> {
  const rt = await client.runtime()
  try {
    rt.storageKey("SubtensorModule", "SiltHeightOffset", [])
  } catch {
    return 0
  }
  const value = await client.storageOrDefault<number | bigint | string>(
    "SubtensorModule",
    "SiltHeightOffset"
  )
  return Number(value ?? 0)
}

/**
 * A block number as people see it: the chain's height plus its offset (BH-5). Undefined while the
 * offset isn't known, and for a number from another network than the one whose offset this is,
 * so a raw height is never shown.
 */
export function shownBlock(
  raw: number | string | undefined,
  offset: number | undefined,
  network?: { of?: string; inUse?: string }
): number | undefined {
  if (network?.of !== undefined && network.of !== network.inUse) return undefined
  if (raw === undefined || raw === "" || offset === undefined) return undefined
  const n = Number(raw)
  return Number.isInteger(n) && n >= 0 ? n + offset : undefined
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

/** Whether an account holds SILT or alpha, has signed, or was carried over from Silt v1. */
export async function accountOnChain(client: SiltClient, address: string) {
  const rt = await client.runtime()
  const [balance, positions, record] = await Promise.all([
    siltBalance(client, address),
    alphaPositions(client, address),
    client.call<string | null>("state_getStorage", [
      toHex(rt.storageKey("HashedAccounts", "MlDsaAccounts", [address])),
    ]),
  ])
  const silt = balance.free + balance.reserved
  return { silt, isUsed: silt > 0n || balance.nonce > 0 || positions.length > 0 || !!record }
}

/** The SILT burned to register a subnet now (it doubles on use and decays). */
/** A subnet's miner registration price now, and the cap it can rise to (4.5.0 tier 1, F2). */
export type NeuronBurn = { netuid: number; burn: bigint; maxBurn: bigint }

/** SubtensorModule.Burn and MaxBurn for one subnet; throws if either can't be read. */
export async function neuronBurn(client: SiltClient, netuid: number): Promise<NeuronBurn> {
  const [burn, maxBurn] = await Promise.all([
    client.storageOrDefault("SubtensorModule", "Burn", [netuid]),
    client.storageOrDefault("SubtensorModule", "MaxBurn", [netuid]),
  ])
  if (burn === null || burn === undefined || maxBurn === null || maxBurn === undefined)
    throw new Error("The registration price can't be read")
  return { netuid, burn: toBig(burn), maxBurn: toBig(maxBurn) }
}

/** The subnet a miner registration is on, if the call is one (4.5.0 tier 1, F2). */
export const burnedRegisterNetuid = (call: DecodedCall | undefined): number | undefined => {
  if (call?.call_module !== "SubtensorModule" || call.call_function !== "burned_register")
    return undefined
  const v = call.call_args.find((x) => x.name === "netuid")?.value
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined
}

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
