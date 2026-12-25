// SPDX-License-Identifier: GPL-3.0-or-later
// Subnet developer mode (4.4): what siltcli shows miners, validators and subnet owners, read from
// SubtensorModule storage. Reads only. Registering a subnet is the one thing the tools sign, and
// it goes through the review like everything else.
import { percent } from "../format"
import type { SiltClient } from "./client"
import { toBig } from "./units"

/** PerU16 values (take, permits) are parts of 65,535. */
export const PER_U16 = 65_535
/** Emission weights are parts of u64::MAX (pallet subnets/emission_weights.rs). */
export const WEIGHT_ONE = 2n ** 64n - 1n

/**
 * Where a subnet's alpha goes each block, as fractions of the whole. The chain keeps one vector
 * per subnet, `[burn, recycle, owner, validator, miner]`; whatever it leaves unassigned is
 * `other` (gamma shares on runtimes that have them).
 */
export type EmissionSplit = {
  owner: number
  validators: number
  miners: number
  burned: number
  recycled: number
  other: number
}

export function emissionSplit(weights: unknown): EmissionSplit {
  if (!Array.isArray(weights) || weights.length !== 5)
    throw new Error("The wallet can't read this subnet's emission split")
  const parts = weights.map(toBig)
  if (parts.some((p) => p < 0n || p > WEIGHT_ONE))
    throw new Error("The wallet can't read this subnet's emission split")
  const total = parts.reduce((a, b) => a + b, 0n)
  const fraction = (p: bigint) => Number((p * 1_000_000n) / WEIGHT_ONE) / 1_000_000
  const [burned, recycled, owner, validators, miners] = parts.map(fraction)
  const rest = total >= WEIGHT_ONE ? 0 : fraction(WEIGHT_ONE - total)
  return { owner, validators, miners, burned, recycled, other: rest < 0.000_01 ? 0 : rest }
}

/** A PerU16 (take, child take) as a fraction. */
export const perU16 = (value: unknown) => Number(toBig(value)) / PER_U16

/** "18.00%", "41.50%", "0.25%", "0.00%": 2 decimals, as siltapp (SILT-NUMBER-FORMAT.md). */
export function percentText(fraction: number): string {
  return percent(Number.isFinite(fraction) && fraction > 0 ? fraction : 0)
}

/** Blocks a neuron may go without new weights before it counts as inactive (misc.rs). */
export const activityCutoffBlocks = (factorMilli: number, tempo: number) =>
  Math.max(1, Math.floor((factorMilli * tempo) / 1000))

export type WeightsState = "none" | "active" | "stale"

/**
 * Whether a neuron's weights count. `lastUpdate` is the block of its last weights (or commit); 0
 * or missing means it never set any. Past the activity cutoff they are stale.
 */
export function weightsState(lastUpdate: number | undefined, best: number, cutoff: number) {
  if (!lastUpdate) return { state: "none" as WeightsState, ago: undefined }
  const ago = Math.max(0, best - lastUpdate)
  return { state: (ago > cutoff ? "stale" : "active") as WeightsState, ago }
}

/** "12 blocks ago (about 36 seconds)" at three seconds a block. */
export function blocksAgoText(blocks: number): string {
  const seconds = blocks * 3
  const about =
    seconds < 120
      ? `${seconds} seconds`
      : seconds < 7200
        ? `${Math.round(seconds / 60)} minutes`
        : seconds < 172_800
          ? `${Math.round(seconds / 3600)} hours`
          : `${Math.round(seconds / 86_400)} days`
  return `${blocks.toLocaleString("en-US")} ${blocks === 1 ? "block" : "blocks"} ago (about ${about})`
}

// ---- reads ----

const num = (v: unknown) => Number(toBig(v))

export type Registration = { netuid: number; uid: number }
export type HotkeyInfo = {
  hotkey: string
  /** validator take, as a fraction */
  take: number
  /** subnets this hotkey has a UID on, lowest netuid first */
  subnets: Registration[]
}

/** The subnets a hotkey has a UID on, and its validator take. */
export async function hotkeyInfo(client: SiltClient, hotkey: string): Promise<HotkeyInfo> {
  const [members, take] = await Promise.all([
    client.storageMap<boolean>("SubtensorModule", "IsNetworkMember", [hotkey]),
    client.storageOrDefault("SubtensorModule", "Delegates", [hotkey]),
  ])
  // under the hotkey's prefix only the netuid is left of each key
  const netuids = members
    .filter(([, v]) => v === true)
    .map(([k]) => num(Array.isArray(k) ? k[k.length - 1] : k))
    .sort((a, b) => a - b)
  const subnets = await Promise.all(
    netuids.map(async (netuid) => {
      const uid = await client.storage("SubtensorModule", "Uids", [netuid, hotkey])
      return uid === null ? null : { netuid, uid: num(uid) }
    })
  )
  return {
    hotkey,
    take: take === null ? 0 : perU16(take),
    subnets: subnets.filter((s): s is Registration => s !== null),
  }
}

/** The hotkeys an account (coldkey) owns, as the chain lists them, with their registrations. */
export async function ownedHotkeys(client: SiltClient, coldkey: string): Promise<HotkeyInfo[]> {
  const owned =
    (await client.storageOrDefault<unknown[]>("SubtensorModule", "OwnedHotkeys", [coldkey])) ?? []
  const list = [...new Set(owned.map(String))]
  return Promise.all(list.map((h) => hotkeyInfo(client, h)))
}

/** The coldkey that owns a hotkey; undefined if no account claims it. */
export async function hotkeyOwner(client: SiltClient, hotkey: string) {
  const owner = await client.storage("SubtensorModule", "Owner", [hotkey])
  return owner === null ? undefined : String(owner)
}

export type TakeLimits = { min: number; max: number }

export async function takeLimits(client: SiltClient): Promise<TakeLimits> {
  const [min, max] = await Promise.all([
    client.storageOrDefault("SubtensorModule", "MinDelegateTake"),
    client.storageOrDefault("SubtensorModule", "MaxDelegateTake"),
  ])
  return { min: min === null ? 0 : perU16(min), max: max === null ? 0 : perU16(max) }
}

export type NeuronWeights = {
  netuid: number
  uid: number
  /** a validator permit: only these neurons' weights move emission */
  permit: boolean
  /** block of the neuron's last weights or commit; undefined if never */
  lastUpdate?: number
  /** how many miners its current weights name */
  weights: number
  best: number
  cutoff: number
  commitReveal: boolean
  /** epochs between a commit and its reveal */
  revealPeriod: number
  /** hashes waiting for their reveal */
  pendingCommits: number
  /** timelocked commits waiting for their reveal round */
  timelockedCommits: number
}

/** A neuron's weights as siltcli's `weights` and `subnet weight-commitments` report them. */
export async function neuronWeights(
  client: SiltClient,
  netuid: number,
  hotkey: string
): Promise<NeuronWeights | undefined> {
  const S = <T = unknown>(item: string, params: unknown[] = []) =>
    client.storageOrDefault<T>("SubtensorModule", item, params)
  const uidRaw = await client.storage("SubtensorModule", "Uids", [netuid, hotkey])
  if (uidRaw === null) return undefined
  const uid = num(uidRaw)
  // mechanism 0's storage index is the netuid itself
  const [
    permits,
    lastUpdates,
    row,
    enabled,
    period,
    tempo,
    factor,
    commits,
    timelocked,
    best,
    registeredAt,
  ] = await Promise.all([
    S<unknown[]>("ValidatorPermit", [netuid]),
    S<unknown[]>("LastUpdate", [netuid]),
    S<unknown[]>("Weights", [netuid, uid]),
    S<boolean>("CommitRevealWeightsEnabled", [netuid]),
    S("RevealPeriodEpochs", [netuid]),
    S("Tempo", [netuid]),
    S("ActivityCutoffFactorMilli", [netuid]),
    client.storage<unknown[]>("SubtensorModule", "WeightCommits", [netuid, hotkey]),
    client.storageMap<unknown[]>("SubtensorModule", "TimelockedWeightCommits", [netuid]),
    client.bestNumber(),
    S("BlockAtRegistration", [netuid, uid]),
  ])
  const last = lastUpdates?.[uid]
  // registering writes its own block as the last update: until a later one, it never set weights
  // (BH-30: "Last weights: block N" was the block it registered in)
  const lastUpdate =
    last === undefined || num(last) <= num(registeredAt ?? 0) ? undefined : num(last)
  return {
    netuid,
    uid,
    permit: permits?.[uid] === true,
    lastUpdate: lastUpdate || undefined,
    weights: row?.length ?? 0,
    best,
    cutoff: activityCutoffBlocks(num(factor ?? 0), num(tempo ?? 0)),
    commitReveal: enabled === true,
    revealPeriod: num(period ?? 0),
    pendingCommits: commits?.length ?? 0,
    timelockedCommits: timelocked
      .flatMap(([, list]) => (Array.isArray(list) ? list : []))
      .filter((c) => Array.isArray(c) && String(c[0]) === hotkey).length,
  }
}

export type SubnetRoles = {
  netuid: number
  split: EmissionSplit
  owner: string
  ownerHotkey: string
  tempo: number
  cutoff: number
  commitReveal: boolean
  revealPeriod: number
  neurons: number
  maxNeurons: number
  /** what a new neuron burns to register, in grains of SILT */
  neuronBurn: bigint
  registrationOpen: boolean
  /** neurons holding a validator permit */
  permits: number
}

/** A subnet's roles and rules: siltcli's `sudo get`, `subnet epoch` and the owner/miner split. */
export async function subnetRoles(client: SiltClient, netuid: number): Promise<SubnetRoles> {
  const S = <T = unknown>(item: string) =>
    client.storageOrDefault<T>("SubtensorModule", item, [netuid])
  const [weights, owner, ownerHotkey, tempo, factor, enabled, period, n, max, burn, open, permits] =
    await Promise.all([
      S("SubnetEmissionWeights"),
      S("SubnetOwner"),
      S("SubnetOwnerHotkey"),
      S("Tempo"),
      S("ActivityCutoffFactorMilli"),
      S<boolean>("CommitRevealWeightsEnabled"),
      S("RevealPeriodEpochs"),
      S("SubnetworkN"),
      S("MaxAllowedUids"),
      S("Burn"),
      S<boolean>("NetworkRegistrationAllowed"),
      S<unknown[]>("ValidatorPermit"),
    ])
  return {
    netuid,
    split: emissionSplit(weights),
    owner: String(owner ?? ""),
    ownerHotkey: String(ownerHotkey ?? ""),
    tempo: num(tempo ?? 0),
    cutoff: activityCutoffBlocks(num(factor ?? 0), num(tempo ?? 0)),
    commitReveal: enabled === true,
    revealPeriod: num(period ?? 0),
    neurons: num(n ?? 0),
    maxNeurons: num(max ?? 0),
    neuronBurn: toBig(burn ?? 0),
    registrationOpen: open === true,
    permits: (permits ?? []).filter((p) => p === true).length,
  }
}
