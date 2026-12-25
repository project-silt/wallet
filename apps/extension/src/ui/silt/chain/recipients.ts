// SPDX-License-Identifier: GPL-3.0-or-later
// Who a transaction pays, and whether Silt knows them (ADDRESS-RULE-DEC17.md, Lee Dec 17 2026,
// with W7's additions; audit W-M1/W-M3). Every transfer, alpha send and staking-reward payee goes
// through here, from the wallet's own screens and from sites, including calls nested in batch,
// proxy and multisig wrappers. Users only ever see 5… addresses.
//
// 1. A pasted silt_…: its check digits are checked and it is converted to its 5… account, the
//    only thing shown ("This is the Silt address 5…"). From then on it is that 5… address, with
//    the same check as any other.
// 2. 5… that has signed on this chain (nonce > 0) or is a carried-over first-chain account
//    (a v1 MlDsaAccounts record, so its SILT can be claimed): "✓ Silt account". A balance alone
//    proves nothing, since anyone can send to any address (BH-27, Lee Dec 22).
// 2a. Well-known public test keys (//Alice to //Ferdie and their //stash, sr25519 and ed25519)
//    always get the stop screen, with "Public test key: funds sent here are lost".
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
  // a well-known public test key (BH-27)
  testKeyMark: "Public test key: funds sent here are lost",
  testKeyBody:
    "Anyone can use this address's key, and Silt can't sign for it, so SILT sent to it can never be moved again.",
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
 * Accounts that pay nobody but that a call ties to this account for good, so they get the same
 * unseen-address stop as a recipient (4.5.0 tier 1, spec rule 2e): linking a hotkey records this
 * account as its owner, and a mistyped or planted hotkey can't be unlinked by a site.
 */
export const GUARDED_ARGS: Record<string, string> = {
  "SubtensorModule.try_associate_hotkey": "hotkey",
  // registering pays a burn for a hotkey this account then owns: a site could hold its key (W7 F2-1)
  "SubtensorModule.burned_register": "hotkey",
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
      if (DEST_ARGS.has(arg.name) || GUARDED_ARGS[fn] === arg.name) out.push(accountIn(v) ?? "?")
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
 * Well-known public test keys, in their Silt (prefix 42) form, derived with @polkadot/keyring: //Alice, //Bob, //Charlie, //Dave,
 * //Eve and //Ferdie, each also with //stash, as sr25519 and as ed25519. Anyone holds their keys,
 * and Silt refuses both kinds of signature, so what is sent to them can't be moved (BH-27).
 */
export const PUBLIC_TEST_KEYS: ReadonlySet<string> = new Set([
  // sr25519
  "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY",
  "5GNJqTPyNqANBkUVMN1LPPrxXnFouWXoe2wNSmmEoLctxiZY",
  "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty",
  "5HpG9w8EBLe5XCrbczpwq5TSXvedjrBGCwqxK1iQ7qUsSWFc",
  "5FLSigC9HGRKVhB9FiEo4Y3koPsNmBmLJbpXg2mp1hXcS59Y",
  "5Ck5SLSHYac6WFt5UZRSsdJjwmpSZq85fd5TRNAdZQVzEAPT",
  "5DAAnrj7VHTznn2AWBemMuyBwZWs6FNFjdyVXUeYum3PTXFy",
  "5HKPmK9GYtE1PSLsS1qiYU9xQ9Si1NcEhdeCq9sw5bqu4ns8",
  "5HGjWAeFDfFCWPsjFQdVV2Msvz2XtMktvgocEZcCj68kUMaw",
  "5FCfAonRZgTFrTd9HREEyeJjDpT397KMzizE6T3DvebLFE7n",
  "5CiPPseXPECbkjWCa6MnjNokrgYjMqmKndv2rSnekmSK2DjL",
  "5CRmqmsiNFExV6VbdmPJViVxrWmkaXXvBrSX8oqBT8R9vmWk",
  // ed25519
  "5FA9nQDVg267DEd8m1ZypXLBnvN7SFxYwV7ndqSYGiN9TTpu",
  "5DdJ9KX9gm9UvZpcpY6av29Q4uzbjuHdp5zEmV6FCh2FXiBc",
  "5GoNkf6WdbxCFnPdAnYYQyCjAKPJgLNxXwPjwTh6DGg6gN3E",
  "5CzfGC7p9sC39Zvb2bg4WgtVvx6c6JVb1SMwsNDVTmRrEas2",
  "5DbKjhNLpqX3zqZdNBc9BGb4fHU1cRBaDhJUskrvkwfraDi6",
  "5H523KwDBYhU1ZksgeZ5tywrQPCc4MZsHzm8Cwuu1ZMDudpd",
  "5ECTwv6cZ5nJQPk6tWfaTrEk8YH2L7X1VT4EL5Tx2ikfFwb7",
  "5CikVYumd29SdWTRtjnrWQiyB2FhLnh22m6S9AF5zvuwY8po",
  "5Ck2miBfCe1JQ4cY3NDsXyBaD6EcsgiVmEFTWwqNSs25XDEq",
  "5GbCociVVNug7QH8bZcHU7JCRAYvVZ4pjamDe9apy7Retd6u",
  "5E2BmpVFzYGd386XRCZ76cDePMB3sfbZp5ZKGUsrG1m6gomN",
  "5CeHpznwUuoj9FKLj7MK7Z15f7ejJgid7fTdCmWnKRLgEaav",
])

export const isPublicTestKey = (address: string) => PUBLIC_TEST_KEYS.has(address)

/**
 * Whether Silt knows an account can be used (BH-27, Lee Dec 22): it has signed on this chain
 * (nonce > 0), or it is a first-chain account carried over at genesis, whose SILT can be claimed
 * (a v1 MlDsaAccounts record, descriptor [2, 11], as legacySigning reads it). A balance alone
 * proves nothing: anyone can send to any address, a public test key included. A public test key
 * can't sign on Silt, so it never has a nonce here and always gets the stop screen; the review and
 * the stop screen also name it as one (isPublicTestKey). A lookup that fails or takes longer than
 * `timeoutMs` counts as never seen.
 * Assumes hashed-account registration stays switched off: do_register_classical sets a new
 * account's nonce to 1 without it signing, so if it is ever switched on, nonce > 0 stops proving
 * a signature (W7 HA-NONCE-1, LOW; on the 4.6 list).
 */
export async function chainKnows(
  client: SiltClient,
  address: string,
  timeoutMs = 8_000
): Promise<boolean> {
  const lookup = async () => {
    const rt = await client.runtime()
    const [{ nonce }, record] = await Promise.all([
      siltBalance(client, address),
      client.call<string | null>("state_getStorage", [
        toHex(rt.storageKey("HashedAccounts", "MlDsaAccounts", [address])),
      ]),
    ])
    return nonce > 0 || !!record?.startsWith("0x020b")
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
