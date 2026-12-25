// SPDX-License-Identifier: GPL-3.0-or-later
// How a validator is named. Its owner chooses the name and can change it at any time, so a name
// stands alone only where no other one on the chain looks like it (W7, 4.3.3). All of it is read
// from the wallet's own node.
import { shortenAddress } from "@ui/util/shortenAddress"
import { fromHex, type SiltClient, toHex } from "./client"
import type { DecodedCall } from "./describe"
import { fold } from "./reads"
import { siltOf } from "./siltForms"
import { toBig } from "./units"

export type ValidatorName = {
  /** safe to show; undefined without one, or where it poses as an address */
  name?: string
  /** in plain letters, no other name on the chain looks like it, and its owner has no second hotkey */
  isUnique: boolean
  /** the account's silt_ address, where the chain holds its key. Most validators have none there. */
  silt?: string
  /** the chain's key record doesn't belong to this account: only the full address is shown */
  isMismatch?: boolean
}

const LONGEST = 32

const textOf = (raw: unknown): string =>
  typeof raw === "string"
    ? raw.startsWith("0x")
      ? new TextDecoder().decode(fromHex(raw))
      : raw
    : Array.isArray(raw) || raw instanceof Uint8Array
      ? new TextDecoder().decode(Uint8Array.from(raw as number[]))
      : ""

/** A name as it is shown: nothing invisible in it, a cut is marked, and it is no address. */
export function safeName(raw: unknown): string | undefined {
  const text = textOf(raw)
    .normalize("NFKC")
    .replace(/[\p{C}\p{DI}\p{Zl}\p{Zp}\u2800]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
  if (!sameLetters(text)) return undefined // nothing that can be read, such as only dots
  // "silt_", in look-alike letters too
  if (
    text
      .split(/[\p{Pc}\u02cd]/u)
      .slice(0, -1)
      .some((part) => sameLetters(part).endsWith("SIIT"))
  )
    return undefined
  if (/[1-9A-HJ-NP-Za-km-z]{20,}/.test(text)) return undefined
  // NFKC turns "…" into "..."; a short address has either
  if (/(^|[^\p{L}\p{N}])[5S][A-Za-z0-9]{1,12}\s*(\.{2,}|[…⋯])/u.test(text)) return undefined
  const letters = [...text]
  return letters.length > LONGEST
    ? `${letters
        .slice(0, LONGEST - 1)
        .join("")
        .trim()}…`
    : text
}

/** Folded further than a subnet's name: too much only adds an address beside the name. */
const sameLetters = (text: string) =>
  fold(text.normalize("NFKD").replace(/\p{M}/gu, ""))
    .replace(/RN/g, "M")
    .replace(/VV/g, "W")
    .replace(/[0Q]/g, "O")
    .replace(/8/g, "B")
    .replace(/6/g, "G")
    .replace(/2/g, "Z")
    .replace(/[1L|]/g, "I")
    .replace(/5/g, "S")
    .replace(/[Ьь]/g, "B")
    .replace(/[ՏՍꓢ]/g, "S")
    .replace(/[ИПՈ]/g, "N")
    .replace(/[ԱЦ]/g, "U")
    .replace(/CI/g, "D")

/** Letters of another alphabet always have an address beside them: no table knows them all (VN-2). */
const isPlain = (name: string) => /^[\x20-\x7e]+…?$/.test(name)

export { siltOf }

/** "stash": its own name, for SILT staking. "hotkey": the name of the account that owns it. */
export type ValidatorKind = "stash" | "hotkey"

const keyOf = (k: unknown) => String(Array.isArray(k) ? k[k.length - 1] : k)

/** Every read must work: part of the names can't show that one of them is the only one. */
export async function validatorNames(
  client: SiltClient,
  accounts: string[],
  kind: ValidatorKind,
  at?: string
): Promise<Record<string, ValidatorName>> {
  const list = [...new Set(accounts)]
  if (!list.length) return {}
  const rt = await client.runtime()
  const [identities, owners, records] = await Promise.all([
    client.storageMap<{ name: unknown }>("SubtensorModule", "IdentitiesV2", [], at),
    kind === "stash"
      ? list
      : Promise.all(
          list.map((a) => client.storage<string>("SubtensorModule", "Owner", [a], at).then(String))
        ),
    Promise.all(
      list.map((a) =>
        client.call<string | null>("state_getStorage", [
          toHex(rt.storageKey("HashedAccounts", "MlDsaAccounts", [a])),
          ...(at ? [at] : []),
        ])
      )
    ),
  ])
  const names = new Map(identities.map(([k, v]) => [keyOf(k), safeName(v?.name)]))
  const uses = new Map<string, number>()
  for (const name of names.values())
    if (name) uses.set(sameLetters(name), (uses.get(sameLetters(name)) ?? 0) + 1)
  const hotkeys = await Promise.all(
    owners.map((o) =>
      kind === "hotkey" && names.get(o)
        ? client
            .storage<string[]>("SubtensorModule", "OwnedHotkeys", [o], at)
            .then((keys) => keys?.length ?? 0)
        : 1
    )
  )
  return Object.fromEntries(
    list.map((account, i) => {
      const name = names.get(owners[i])
      return [
        account,
        {
          name,
          isUnique:
            !!name && isPlain(name) && uses.get(sameLetters(name)) === 1 && hotkeys[i] === 1,
          ...siltOf(account, records[i]),
        },
      ]
    })
  )
}

/**
 * The name alone, or with the short 5… address. A name that isn't the only one of its kind, or
 * none at all, shows the short address: that is all that tells them apart. No silt_ form is ever
 * shown (Lee, Dec 17).
 */
export function validatorText(
  account: string,
  found: ValidatorName | undefined,
  withAddress = false
): string {
  const { name, isUnique, isMismatch } = found ?? {}
  if (isMismatch) return account
  const short = shortenAddress(account)
  if (!name) return short
  return !isUnique || withAddress ? `${name} (${short})` : name
}

type Named = { account: string; kind: ValidatorKind; netuid?: number; held?: boolean }

/** The validators a call names, and what each has to be for that call. Not those it pays. */
export function validatorsIn(call: DecodedCall): Named[] {
  const arg = (name: string) => call.call_args.find((x) => x.name === name)?.value
  const idOf = (v: unknown) =>
    typeof v === "string"
      ? v
      : v && typeof v === "object" && "Id" in v
        ? String((v as { Id: unknown }).Id)
        : undefined
  const named = (v: unknown, rest: Omit<Named, "account">): Named[] => {
    const account = idOf(v)
    return account ? [{ account, ...rest }] : []
  }
  const netuid = () => Number(toBig(arg("netuid")))
  switch (`${call.call_module}.${call.call_function}`) {
    case "Staking.nominate":
      return ((arg("targets") as unknown[]) ?? []).flatMap((t) => named(t, { kind: "stash" }))
    case "Staking.payout_stakers":
    case "Staking.payout_stakers_by_page":
      return named(arg("validator_stash"), { kind: "stash" })
    case "SubtensorModule.stake_alpha":
      return named(arg("hotkey"), { kind: "hotkey", netuid: netuid() })
    case "SubtensorModule.unstake_alpha":
      return named(arg("hotkey"), { kind: "hotkey", netuid: netuid(), held: true })
    case "OrderBook.place_offer":
      return [
        ...named(arg("stake_to"), { kind: "hotkey", netuid: netuid() }),
        ...named(arg("from_hotkey"), { kind: "hotkey", netuid: netuid(), held: true }),
      ]
    case "Utility.batch_all":
      return ((arg("calls") as DecodedCall[]) ?? []).flatMap(validatorsIn)
    default:
      return []
  }
}

/** What a review calls each validator of a call. One that isn't here is shown by its address. */
export type ValidatorLabels = Record<string, { text: string; hasName: boolean }>

const TIMEOUT = 8_000

/**
 * Read once for a review, before it can be approved: names and validators at one finalized block,
 * the signer's own stake at the newest one, like the amounts in the forms. A read that fails,
 * or doesn't end, leaves them all out: the full addresses are shown (W7).
 */
export async function validatorLabels(
  client: SiltClient,
  call: DecodedCall,
  signer: string,
  timeoutMs = TIMEOUT
): Promise<ValidatorLabels> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<ValidatorLabels>((resolve) => {
    timer = setTimeout(() => resolve({}), timeoutMs)
  })
  try {
    return await Promise.race([readLabels(client, call, signer).catch(() => ({})), late])
  } finally {
    clearTimeout(timer)
  }
}

async function readLabels(
  client: SiltClient,
  call: DecodedCall,
  signer: string
): Promise<ValidatorLabels> {
  const all = validatorsIn(call)
  if (!all.length) return {}
  const at = await client.call<string>("chain_getFinalizedHead")
  const read = (kind: ValidatorKind) =>
    validatorNames(
      client,
      all.filter((v) => v.kind === kind).map((v) => v.account),
      kind,
      at
    )
  const isStash = all.some((v) => v.kind === "stash")
  const [stashes, hotkeys, valid, stakes] = await Promise.all([
    read("stash"),
    read("hotkey"),
    isStash ? client.storageMap("Staking", "Validators", [], at) : [],
    all.some((v) => v.held)
      ? client.runtimeApi<{ hotkey: string; netuid: number; stake: unknown }[]>(
          "StakeInfoRuntimeApi",
          "get_stake_info_for_coldkey",
          [signer]
          // not `at`: a stake of the last minute isn't final yet, but it can be taken back (VN-6)
        )
      : [],
  ])
  const validating = new Set(valid.map(([k]) => keyOf(k)))
  const isHeld = ({ account, netuid }: Named) =>
    stakes.some((s) => s.hotkey === account && Number(s.netuid) === netuid && toBig(s.stake) > 0n)
  /** registered on the subnet, with the right to validate there */
  const hasPermit = async ({ account, netuid }: Named) => {
    const [uid, permits] = await Promise.all([
      client.storage<unknown>("SubtensorModule", "Uids", [netuid, account], at),
      client.storage<boolean[]>("SubtensorModule", "ValidatorPermit", [netuid], at),
    ])
    return uid !== null && uid !== undefined && permits?.[Number(toBig(uid))] === true
  }
  const labels: ValidatorLabels = {}
  for (const v of all) {
    const ok = v.held
      ? isHeld(v)
      : v.kind === "stash"
        ? validating.has(v.account)
        : await hasPermit(v)
    const found = (v.kind === "stash" ? stashes : hotkeys)[v.account]
    const label = ok
      ? {
          text: validatorText(v.account, found, v.held),
          hasName: !!found?.name && !found.isMismatch,
        }
      : {
          text: `${v.account} (${v.held ? "you have no stake there" : "not a current validator"})`,
          hasName: false,
        }
    // named twice for two purposes, and not the same for both: only its address is right
    const was = labels[v.account]
    const refused = [was, label].find((l) => l?.text.startsWith(`${v.account} (`))
    labels[v.account] =
      was && was.text !== label.text
        ? (refused ?? { text: v.account, hasName: false }) // its warning stays (VN-4)
        : label
  }
  return labels
}
