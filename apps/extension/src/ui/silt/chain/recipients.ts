// SPDX-License-Identifier: GPL-3.0-or-later
// Who a transaction pays, and whether Silt knows them (ADDRESS-RULE-DEC17.md, Lee Dec 17 2026,
// with W7's additions; audit W-M1/W-M3). Every transfer, alpha send and staking-reward payee goes
// through here, from the wallet's own screens and from sites, including calls nested in batch,
// proxy and multisig wrappers. Users only ever see 5… addresses.
//
// 1. A pasted silt_…: its check digits are checked and it is converted to its 5… account, the
//    only thing shown ("This is the Silt address 5…"). From then on it is that 5… address, with
//    the same check as any other.
// 2. 5… the chain knows (nonce > 0, any free or reserved SILT, or a HashedAccounts record):
//    "✓ Silt account".
// 3. 5… the chain has never seen: a stop screen with a required tick box. The signing step
//    refuses to sign until it is ticked. A failed or slow lookup counts as never seen.
// 4. Other networks' formats (tao_, bth, SS58 prefixes other than 42, hex, EVM 0x…): blocked,
//    never converted.
// 5. A silt_ address with wrong check digits: its own message.
import type { Account, AccountKeypair } from "@talismn/keyring"
import type { SiltClient } from "./client"
import { toHex } from "./client"
import type { DecodedCall } from "./describe"
import { legacySigning, siltBalance } from "./reads"
import { decodeSiltAddress, SiltAddressError } from "./siltAddress"

/** The exact user-facing words, in one place (ADDRESS-RULE-DEC17.md). */
export const ADDRESS_TEXT = {
  knownMark: "✓ Silt account",
  ownMark: "✓ Your account",
  stopTitle: "Silt hasn't seen this address before",
  // the title and this read as the rule's one text (ADDRESS-RULE-DEC17.md)
  stopBody: "If it came from Bittensor, Polkadot or an exchange, SILT sent to it is lost for good.",
  stopTick: "I've checked this address comes from a Silt wallet.",
  goBack: "Go back",
  continue: "Continue",
  bittensor: "That's a Bittensor address. Ask for their Silt address instead.",
  otherNetwork: "That's an address on another network. Ask for their Silt address instead.",
  typo: "This address has a typo: its check digits don't match. Copy it again.",
  notSilt: "That is not a Silt address.",
  empty: "Enter a Silt address",
  spaces: "An address has no spaces in it.",
  hint: "A Silt address starts with 5",
  refused: "Silt hasn't seen this address before. Go back and confirm it first.",
  unreadableTitle: "This call's recipient can't be read",
  unreadableBody:
    "Silt Wallet can't check who this pays, so it won't sign it. This includes multisig approvals that carry only a hash of the call.",
  checking: "Checking the address…",
  // an earlier account of the wallet's own (audit WA-1)
  lostMark: "This account can't be used on Silt mainnet",
  lostBody:
    "This goes to a mining account of yours that had no SILT when the first Silt chain ended, so it can't be used on Silt mainnet. Whatever is sent there can never be moved again, so the wallet won't sign it. Choose another account.",
  uncheckedMark: "Can't be checked yet",
  uncheckedBody:
    "This goes to a mining account of yours, and the wallet can't check yet whether it can be used on Silt mainnet. Try again in a moment.",
} as const

export class AddressError extends Error {
  constructor(
    readonly code: "empty" | "spaces" | "bittensor" | "other-network" | "typo" | "not-silt",
    message: string
  ) {
    super(message)
  }
}

/** The parts of bittensor-core this needs. */
export type RecipientCore = {
  ss58Decode(address: string): Uint8Array
  decodeReceivingAddress?: (address: string) => Uint8Array
  Keypair: {
    fromHashedDescriptor(
      descriptor: Uint8Array,
      ss58Format?: number
    ): { ss58Address: string; free?: () => void }
  }
}

export type Recipient = {
  /** the account the chain pays (5…): the only address ever shown */
  account: string
  /** a silt_ address was pasted and converted: say "This is the Silt address 5…" */
  converted?: boolean
}

/** What is shown, and only this, after a pasted silt_ address is converted (Lee, Dec 17). */
export const convertedText = (account: string) => `This is the Silt address ${account}.`

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"

/** The SS58 network prefix of a base58 string, or undefined if it isn't base58. */
export function ss58Prefix(text: string): number | undefined {
  let n = 0n
  for (const c of text) {
    const i = B58.indexOf(c)
    if (i < 0) return undefined
    n = n * 58n + BigInt(i)
  }
  const bytes: number[] = []
  while (n > 0n) {
    bytes.unshift(Number(n & 0xffn))
    n >>= 8n
  }
  for (const c of text) {
    if (c !== "1") break
    bytes.unshift(0)
  }
  if (!bytes.length) return undefined
  // One-byte prefixes are 0–63; 64–127 start a two-byte prefix (never 42).
  return bytes[0] < 64 ? bytes[0] : 64 + bytes[0]
}

/** Read what the user typed or pasted as a Silt recipient. Throws an AddressError. */
export function classifyInput(core: RecipientCore, input: string): Recipient {
  const text = input.trim()
  if (!text) throw new AddressError("empty", ADDRESS_TEXT.empty)
  if (/\s/.test(text)) throw new AddressError("spaces", ADDRESS_TEXT.spaces)
  if (/^(tao|bth1|bth2)_/i.test(text)) throw new AddressError("bittensor", ADDRESS_TEXT.bittensor)
  if (/^silt_/i.test(text)) {
    if (!text.startsWith("silt_")) throw new AddressError("typo", ADDRESS_TEXT.typo)
    // The 61-character form names a classical (Sr25519/Ed25519) hashed account, which Silt v2
    // can't sign for (audit SA-H1): another network's address as far as a sender is concerned.
    if (text.length === 61) throw new AddressError("other-network", ADDRESS_TEXT.otherNetwork)
    let descriptor: Uint8Array
    try {
      // The wallet's own decoder: post-quantum accounts only, fixed and rotating (siltAddress.ts).
      descriptor = decodeSiltAddress(text)
    } catch (e) {
      if (e instanceof SiltAddressError && e.code === "invalid")
        throw new AddressError("not-silt", ADDRESS_TEXT.notSilt)
      throw new AddressError("typo", ADDRESS_TEXT.typo)
    }
    const view = core.Keypair.fromHashedDescriptor(descriptor, 42)
    try {
      return { account: view.ss58Address, converted: true }
    } finally {
      view.free?.()
    }
  }
  // Another network's prefix_ format, EVM 0x…, or raw hex: never converted into 5….
  if (/^[a-z][a-z0-9]*_/i.test(text) || /^0x/i.test(text) || /^[0-9a-f]{64}$/i.test(text))
    throw new AddressError("other-network", ADDRESS_TEXT.otherNetwork)
  const prefix = ss58Prefix(text)
  if (prefix === undefined) throw new AddressError("not-silt", ADDRESS_TEXT.notSilt)
  try {
    core.ss58Decode(text)
  } catch {
    throw new AddressError("not-silt", ADDRESS_TEXT.notSilt)
  }
  if (prefix !== 42) throw new AddressError("other-network", ADDRESS_TEXT.otherNetwork)
  return { account: text }
}

/**
 * Argument names that pay or credit another account. recipients.test.ts walks the runtime
 * metadata: every account-typed call argument must be here, be `payee`, or be on its list of
 * arguments that don't pay anyone (audit WA-L1), so a new runtime can't open a gap unnoticed.
 */
export const DEST_ARGS = new Set([
  "dest",
  "dest_coldkey",
  "destination_coldkey",
  "new_coldkey",
  "service",
  "beneficiary",
  "to",
])

/**
 * Arguments that only count as a recipient on one call, because the same name means something
 * else elsewhere (Lee, Dec 11): child hotkeys take a share of the parent's validator rewards, and
 * a proxy delegate gets control of the account. They get the same check as a payee Account(x).
 */
export const CALL_DEST_ARGS: Record<string, string> = {
  "SubtensorModule.set_children": "children",
  "Proxy.add_proxy": "delegate",
}

/**
 * Calls that carry only a hash of the call they approve, so the approver can't see who it pays
 * (audit WA-L2). They are refused like an unreadable destination.
 */
const HASH_ONLY = new Set(["Multisig.approve_as_multi", "Multisig.approve_as_multi_safe"])

/** An account in a decoded argument: a plain address, MultiAddress::Id or a payee Account(x). */
function accountIn(value: unknown): string | undefined {
  if (typeof value === "string") return value
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>
    if (typeof o.Id === "string") return o.Id
    if (typeof o.Account === "string") return o.Account
  }
  return undefined
}

const isCall = (v: unknown): v is DecodedCall =>
  !!v && typeof v === "object" && "call_module" in v && "call_function" in v

/**
 * Every account a call pays or names as a reward payee, including calls nested inside batch,
 * proxy and multisig wrappers. Accounts that can't be read are reported as "?" so the review
 * stops on them.
 */
export function destinationsOf(call: DecodedCall): string[] {
  const out: string[] = []
  const walk = (c: DecodedCall) => {
    const fn = `${c.call_module}.${c.call_function}`
    if (HASH_ONLY.has(fn)) out.push("?")
    for (const arg of c.call_args) {
      const v = arg.value
      if (DEST_ARGS.has(arg.name)) out.push(accountIn(v) ?? "?")
      else if (CALL_DEST_ARGS[fn] === arg.name) {
        // set_children: [[proportion, child], …]; add_proxy: the delegate
        const items = Array.isArray(v) ? v.map((x) => (Array.isArray(x) ? x[1] : x)) : [v]
        for (const x of items) out.push(accountIn(x) ?? "?")
      } else if (arg.name === "payee") {
        // RewardDestination: only Account(x) pays someone else.
        if (v && typeof v === "object" && "Account" in (v as object)) out.push(accountIn(v) ?? "?")
      } else if (isCall(v)) walk(v)
      else if (Array.isArray(v)) for (const x of v) if (isCall(x)) walk(x)
    }
  }
  walk(call)
  return [...new Set(out)]
}

/**
 * A site's call arguments, before the wallet encodes them: every recipient must be written as a
 * Silt address. A Polkadot, Kusama, EVM or hex form is refused here rather than converted,
 * because encoding would silently turn it into a 5… address (W7). Walks nested calls too.
 */
export function assertSiltAddresses(core: RecipientCore, args: unknown, key = ""): void {
  if (typeof args === "string") {
    if (
      DEST_ARGS.has(key) ||
      Object.values(CALL_DEST_ARGS).includes(key) ||
      key === "Account" ||
      key === "Id"
    ) {
      const r = classifyInput(core, args)
      if (r.converted)
        throw new AddressError("not-silt", "Sites must send a Silt address that starts with 5.")
    }
    return
  }
  if (Array.isArray(args)) for (const x of args) assertSiltAddresses(core, x, key)
  else if (args && typeof args === "object")
    for (const [k, v] of Object.entries(args)) assertSiltAddresses(core, v, k)
}

/**
 * "lost": an earlier (v1) account of the wallet's own that can never sign on mainnet.
 * "unchecked": one that couldn't be looked up on mainnet. Neither can be confirmed.
 */
export type Standing = "own" | "known" | "unknown" | "lost" | "unchecked"

/** The recipients that need no stop screen, and what is needed to tell. */
export type Cleared = {
  /** the wallet's own accounts, earlier ones left out */
  own: string[]
  /** the wallet's own earlier (v1) accounts: each has to be carried over to count as own */
  earlier?: string[]
  /** the client is on Silt mainnet, as this wallet accepted it */
  isMainnet: boolean
}

/** The wallet's own accounts that hold a key, with the earlier ones apart (audit WA-1). */
export const ownAccounts = (accounts: Account[]): { own: string[]; earlier: string[] } => {
  const keys = accounts.filter((a) => a.type === "keypair")
  const isEarlier = (a: AccountKeypair) => a.curve !== "silt-mldsa65"
  return {
    own: keys.filter((a) => !isEarlier(a)).map((a) => a.address),
    earlier: keys.filter(isEarlier).map((a) => a.address),
  }
}

/**
 * The HashedAccounts maps whose record means the chain knows an account: MlDsaAccounts (a mined
 * chain account) and Accounts (a new-style registration), as siltcli's chain_knows reads them.
 */
export const HASHED_RECORDS = ["MlDsaAccounts", "Accounts"] as const

/**
 * Whether the chain knows an account: it has sent anything (nonce > 0), holds any free or
 * reserved SILT, or has a HashedAccounts record in either map (HASHED_RECORDS).
 * Never seen = nonce 0, no SILT and no record (W7). A lookup that fails or takes longer than
 * `timeoutMs` counts as never seen, never as known.
 */
export async function chainKnows(
  client: SiltClient,
  address: string,
  timeoutMs = 8_000
): Promise<boolean> {
  const lookup = async () => {
    const rt = await client.runtime()
    const record = (item: string) => {
      // A runtime without this map has no such record; a failed read still fails the lookup.
      let key: Uint8Array
      try {
        key = rt.storageKey("HashedAccounts", item, [address])
      } catch {
        return Promise.resolve(null)
      }
      return client.call<string | null>("state_getStorage", [toHex(key)])
    }
    const [account, ...records] = await Promise.all([
      siltBalance(client, address),
      ...HASHED_RECORDS.map(record),
    ])
    return (
      account.nonce > 0 || account.free + account.reserved > 0n || records.some((r) => r !== null)
    )
  }
  return inTime(lookup, false, timeoutMs)
}

/** What `lookup` finds, or `otherwise` if it fails or takes too long. */
export async function inTime<T>(
  lookup: () => Promise<T>,
  otherwise: T,
  timeoutMs = 8_000
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(otherwise), timeoutMs)
  })
  try {
    return await Promise.race([lookup().catch(() => otherwise), timeout])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * An earlier account of the wallet's own. Its key works only if the new chain's first block
 * carried it over, and no record can be added later. So it is never own unless the chain says so:
 * on mainnet it is refused, elsewhere it is an address like any other.
 */
async function earlierStanding(
  client: SiltClient,
  address: string,
  isMainnet: boolean
): Promise<Standing> {
  const state = await inTime(() => legacySigning(client, address), undefined)
  if (state === "ready") return "own"
  if (isMainnet) return state === "not-migrated" ? "lost" : "unchecked"
  return (await chainKnows(client, address)) ? "known" : "unknown"
}

/** The standing of each destination. */
export async function standings(
  client: SiltClient,
  destinations: string[],
  { own, earlier = [], isMainnet }: Cleared
): Promise<Record<string, Standing>> {
  const entries = await Promise.all(
    destinations.map(async (d): Promise<[string, Standing]> => {
      if (earlier.includes(d)) return [d, await earlierStanding(client, d, isMainnet)]
      if (own.includes(d)) return [d, "own"]
      if (d === "?") return [d, "unknown"]
      return [d, (await chainKnows(client, d)) ? "known" : "unknown"]
    })
  )
  return Object.fromEntries(entries)
}

/** Why a recipient can't be paid at all, whatever the user confirms. */
export function refusedRecipient(recipients: Record<string, Standing>): string | undefined {
  const all = Object.values(recipients)
  if (all.includes("lost")) return ADDRESS_TEXT.lostBody
  if (all.includes("unchecked")) return ADDRESS_TEXT.uncheckedBody
  return undefined
}

/**
 * The signing step's check: every destination is the wallet's own, is known to the chain, or
 * the user ticked the stop screen for it. Throws otherwise. A converted silt_ gets no pass.
 */
export async function assertRecipientsCleared(
  client: SiltClient,
  call: DecodedCall,
  cleared: Cleared & { confirmed?: string[] }
) {
  const dests = destinationsOf(call)
  const s = await standings(client, dests, cleared)
  const refused = refusedRecipient(s)
  if (refused) throw new Error(refused)
  // An unreadable destination ("?") can never be confirmed.
  const blocked = dests.filter(
    (d) => d === "?" || (s[d] === "unknown" && !cleared.confirmed?.includes(d))
  )
  if (blocked.length) throw new Error(ADDRESS_TEXT.refused)
}
