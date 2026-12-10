// SPDX-License-Identifier: GPL-3.0-or-later
// NPoS staking reads (plan task D4): Polkadot's classic pallet-staking with Silt's two changes,
// nominators can't be slashed and unstake at once (silt-subtensor silt/NPOS.md 2A).
import { type SiltClient, toHex } from "./client"
import { toBig } from "./units"

const PERBILL = 1_000_000_000n

/**
 * Silt's UnbondedInEra entry: (bond before the first instant unstake in the era, lowest bond in
 * the era). Payout counts `exposure × lowest ÷ before` (pallet-staking `reward_bearing`).
 */
type Unbonded = [unknown, unknown] | null
const unbondedAmount = (u: Unbonded) => (u ? toBig(u[0]) - toBig(u[1]) : 0n)
export function rewardBearing(exposure: bigint, u: Unbonded): bigint {
  if (!u) return exposure
  const before = toBig(u[0])
  const lowest = toBig(u[1])
  if (before === 0n) return exposure < lowest ? exposure : lowest
  // Perbill::from_rational(lowest, before) * exposure, rounded down like the chain
  const parts = (lowest * PERBILL) / before
  // Perbill × value rounds to the nearest, ties down
  const x = exposure * parts
  const q = x / PERBILL
  return (x % PERBILL) * 2n > PERBILL ? q + 1n : q
}

/** A map key's params: single-key maps decode to the bare key, multi-key maps to an array. */
const keyOf = (k: unknown) => (Array.isArray(k) ? k[0] : k)

const variantName = (v: unknown) =>
  typeof v === "string" ? v : v && typeof v === "object" ? Object.keys(v)[0] : String(v)

/** BTreeMap<AccountId, u32> decodes as pairs or as an object, depending on the codec. */
const pairs = (m: unknown): [string, number][] =>
  Array.isArray(m)
    ? (m as [unknown, unknown][]).map(([k, v]) => [String(k), Number(v)])
    : m && typeof m === "object"
      ? Object.entries(m as Record<string, unknown>).map(([k, v]) => [k, Number(v)])
      : []

export type Payee = { kind: "Staked" | "Stash" | "Account" | "None" | string; account?: string }

export type StakingAccount = {
  stash: string
  /** bonded SILT, including any still unlocking */
  total: bigint
  /** bonded SILT that counts for staking */
  active: bigint
  unlocking: { value: bigint; era: number }[]
  payee: Payee | null
  /** validators nominated, if nominating */
  targets: string[] | null
  /** the account offers to validate */
  validating: boolean
  /** a validator, or a validator in the last BondingDuration eras: unstaking waits */
  slowUnbond: boolean
  /** SILT unstaked during the active era: this era's reward on it is forfeited */
  unbondedThisEra: bigint
}

export type StakingChain = {
  activeEra: number
  /** ms since 1970 when the active era started, if known */
  eraStart: number | null
  minNominatorBond: bigint
  minValidatorBond: bigint
  bondingDuration: number
  validatorCount: number
  /** eras whose rewards can still be paid out */
  historyDepth: number
}

export async function stakingChain(client: SiltClient): Promise<StakingChain> {
  const [active, minNom, minVal, count, bonding, depth] = await Promise.all([
    client.storage<{ index: unknown; start: unknown }>("Staking", "ActiveEra"),
    client.storage("Staking", "MinNominatorBond"),
    client.storage("Staking", "MinValidatorBond"),
    client.storage("Staking", "ValidatorCount"),
    client.constant("Staking", "BondingDuration"),
    client.constant("Staking", "HistoryDepth"),
  ])
  return {
    activeEra: Number(active?.index ?? 0),
    eraStart: active?.start != null ? Number(toBig(active.start)) : null,
    minNominatorBond: toBig(minNom),
    minValidatorBond: toBig(minVal),
    bondingDuration: Number(bonding),
    validatorCount: Number(count ?? 0),
    historyDepth: Number(depth),
  }
}

/** Whether a key exists (for maps whose missing entries decode as a default). */
async function has(client: SiltClient, pallet: string, item: string, params: unknown[]) {
  const rt = await client.runtime()
  const raw = await client.call<string | null>("state_getStorage", [
    toHex(rt.storageKey(pallet, item, params)),
  ])
  return raw !== null
}

export async function stakingAccount(
  client: SiltClient,
  stash: string,
  activeEra: number
): Promise<StakingAccount | null> {
  const controller = await client.storage<string>("Staking", "Bonded", [stash])
  if (!controller) return null
  const [ledger, payee, nominations, validating, unbondFrom, unbonded] = await Promise.all([
    client.storage<{
      total: unknown
      active: unknown
      unlocking: { value: unknown; era: unknown }[]
    }>("Staking", "Ledger", [controller]),
    client.storage<unknown>("Staking", "Payee", [stash]),
    client.storage<{ targets: unknown[] }>("Staking", "Nominators", [stash]),
    has(client, "Staking", "Validators", [stash]),
    client.storage<unknown>("Staking", "ValidatorUnbondFrom", [stash]),
    client.storage<Unbonded>("Staking", "UnbondedInEra", [activeEra, stash]),
  ])
  const payeeKind = payee == null ? null : variantName(payee)
  return {
    stash,
    total: toBig(ledger?.total),
    active: toBig(ledger?.active),
    unlocking: (ledger?.unlocking ?? []).map((c) => ({
      value: toBig(c.value),
      era: Number(c.era),
    })),
    payee:
      payeeKind == null
        ? null
        : {
            kind: payeeKind,
            account:
              payeeKind === "Account"
                ? String((payee as Record<string, unknown>).Account)
                : undefined,
          },
    targets: nominations ? nominations.targets.map((t) => String(t)) : null,
    validating,
    slowUnbond: validating || (unbondFrom != null && Number(unbondFrom) > activeEra),
    unbondedThisEra: unbondedAmount(unbonded),
  }
}

export type ValidatorInfo = {
  stash: string
  /** 0–1 */
  commission: number
  blocked: boolean
  /** the validator's own bonded SILT (slashable) */
  selfStake: bigint
  /** own stake plus every nomination backing it now (what the next election counts) */
  totalBacking: bigint
  nominators: number
  /** in the active set this session */
  active: boolean
  /** era points so far in the active era */
  points: number
}

/** Every validator candidate, with commission, self-stake and backing, most backed first. */
export async function validators(client: SiltClient, activeEra: number): Promise<ValidatorInfo[]> {
  const [candidates, ledgers, bonded, nominators, session, points] = await Promise.all([
    client.storageMap<{ commission: unknown; blocked: boolean }>("Staking", "Validators"),
    client.storageMap<{ stash: unknown; active: unknown }>("Staking", "Ledger"),
    client.storageMap<unknown>("Staking", "Bonded"),
    client.storageMap<{ targets: unknown[] }>("Staking", "Nominators"),
    client.storage<unknown[]>("Session", "Validators"),
    client.storage<{ total: unknown; individual: unknown }>("Staking", "ErasRewardPoints", [
      activeEra,
    ]),
  ])
  const controllerOf = new Map(bonded.map(([k, v]) => [String(keyOf(k)), String(v)]))
  const activeOf = new Map(ledgers.map(([k, v]) => [String(keyOf(k)), toBig(v.active)]))
  const bond = (stash: string) => activeOf.get(controllerOf.get(stash) ?? stash) ?? 0n
  const backing = new Map<string, { total: bigint; count: number }>()
  for (const [k, n] of nominators) {
    const amount = bond(String(keyOf(k)))
    for (const t of n.targets ?? []) {
      const b = backing.get(String(t)) ?? { total: 0n, count: 0 }
      backing.set(String(t), { total: b.total + amount, count: b.count + 1 })
    }
  }
  const activeSet = new Set((session ?? []).map(String))
  const pointsOf = new Map(pairs(points?.individual))
  return candidates
    .map(([k, prefs]) => {
      const stash = String(keyOf(k))
      const self = bond(stash)
      const b = backing.get(stash) ?? { total: 0n, count: 0 }
      return {
        stash,
        commission: Number(toBig(prefs.commission)) / Number(PERBILL),
        blocked: !!prefs.blocked,
        selfStake: self,
        totalBacking: self + b.total,
        nominators: b.count,
        active: activeSet.has(stash),
        points: pointsOf.get(stash) ?? 0,
      }
    })
    .sort((a, b) =>
      b.totalBacking > a.totalBacking ? 1 : b.totalBacking < a.totalBacking ? -1 : 0
    )
}

export type EraReward = {
  era: number
  validator: string
  /** this account's reward for the era through that validator, in grains */
  amount: bigint
  /** the exposure page holding this account; payout_stakers pays one page */
  page: number
  claimed: boolean
}

/**
 * This account's staking rewards in the last `count` finished eras, through the validators it
 * nominates now and its own validator, computed as the chain pays them: the era reward split by
 * points, less commission, pro rata to exposure. Silt rule: SILT unstaked during an era earns
 * nothing for that era, so it is taken off the exposure.
 */
export async function eraRewards(
  client: SiltClient,
  stash: string,
  validatorsToCheck: string[],
  activeEra: number,
  count = 14
): Promise<EraReward[]> {
  const out: EraReward[] = []
  const eras = Array.from({ length: Math.min(count, activeEra) }, (_, i) => activeEra - 1 - i)
  await Promise.all(
    eras.map(async (era) => {
      const [reward, points, unbonded] = await Promise.all([
        client.storage<unknown>("Staking", "ErasValidatorReward", [era]),
        client.storage<{ total: unknown; individual: unknown }>("Staking", "ErasRewardPoints", [
          era,
        ]),
        client.storage<Unbonded>("Staking", "UnbondedInEra", [era, stash]),
      ])
      const total = toBig(reward)
      const totalPoints = BigInt(Number(points?.total ?? 0))
      if (total === 0n || totalPoints === 0n) return
      const pointsOf = new Map(pairs(points?.individual))
      for (const v of new Set(validatorsToCheck)) {
        const p = BigInt(pointsOf.get(v) ?? 0)
        if (!p) continue
        const overview = await client.storage<{
          total: unknown
          own: unknown
          page_count: unknown
        }>("Staking", "ErasStakersOverview", [era, v])
        if (!overview) continue
        const exposureTotal = toBig(overview.total)
        if (!exposureTotal) continue
        const [prefs, claimedPages] = await Promise.all([
          client.storage<{ commission: unknown }>("Staking", "ErasValidatorPrefs", [era, v]),
          client.storage<unknown[]>("Staking", "ClaimedRewards", [era, v]),
        ])
        const commission = toBig(prefs?.commission)
        const payout = (total * p) / totalPoints
        const commissionPart = (payout * commission) / PERBILL
        const rest = payout - commissionPart
        let mine = 0n
        let page = 0
        if (v === stash) {
          mine = commissionPart + (rest * toBig(overview.own)) / exposureTotal
        } else {
          for (let i = 0; i < Number(overview.page_count ?? 0); i++) {
            const paged = await client.storage<{ others: { who: unknown; value: unknown }[] }>(
              "Staking",
              "ErasStakersPaged",
              [era, v, i]
            )
            const me = paged?.others.find((o) => String(o.who) === stash)
            if (me) {
              mine = (rest * rewardBearing(toBig(me.value), unbonded)) / exposureTotal
              page = i
              break
            }
          }
        }
        if (mine > 0n)
          out.push({
            era,
            validator: v,
            amount: mine,
            page,
            claimed: (claimedPages ?? []).map(Number).includes(page),
          })
      }
    })
  )
  return out.sort((a, b) => b.era - a.era)
}

export type AutoBuyState = {
  /** false when the runtime has no AutoBuy pallet (cut from genesis, plan task A7) */
  available: boolean
  plan: [number, number][]
  /** blocks each round spends over, and the price cap over the 24-hour average (0–1) */
  window: number
  maxPremium: number
}

export async function autoBuy(client: SiltClient, stash: string): Promise<AutoBuyState> {
  const rt = await client.runtime()
  try {
    rt.storageEntry("AutoBuy", "Plans")
  } catch {
    return { available: false, plan: [], window: 0, maxPremium: 0 }
  }
  const [plan, window, premium] = await Promise.all([
    client.storage<[unknown, unknown][]>("AutoBuy", "Plans", [stash]),
    client.constant("AutoBuy", "BuyWindow"),
    client.constant("AutoBuy", "MaxPremium"),
  ])
  return {
    available: true,
    plan: (plan ?? []).map(([n, p]) => [Number(n), Number(p)]),
    window: Number(window),
    maxPremium: Number(toBig(premium)) / Number(PERBILL),
  }
}
