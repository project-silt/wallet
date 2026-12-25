// SPDX-License-Identifier: GPL-3.0-or-later
// The dApp connection protocol (WALLET-DAPP-API.md, plan task D8), shared by the page script, the
// content-script bridge, the background and the wallet's prompt window. Keep it dependency-free:
// the page script is bundled from this file into every allowed site.

export const DAPP_PORT = "silt-dapp"
export const PAGE_SOURCE = "silt-wallet-page"
export const CONTENT_SOURCE = "silt-wallet-content"
export const API_VERSION = "1.0.0"

/**
 * Sites that may ask to connect, from the manifest. Everything else is refused without a prompt,
 * except Silt Console once the person has allowed it (CONSOLE_ORIGINS below). Console isn't here:
 * a new site in the manifest is a host privilege increase, which Chrome answers by turning the
 * wallet off for everyone updating until they accept it (Lee, Dec 22).
 */
export const ALLOWED_ORIGINS = ["https://siltapp.io", "https://testnet.siltapp.io"]

/**
 * Local development sites (`http://127.0.0.1:<port>`, `http://localhost:<port>`) are allowed only
 * in builds made with WXT_SILT_LOCAL_SITES=1. Store builds never trust them: any program on the
 * computer could serve such a page and queue signing prompts (audit W-M2).
 */
export const LOCAL_SITES = import.meta.env?.WXT_SILT_LOCAL_SITES === "1"

/** The same list as content-script match patterns. Match patterns ignore ports. */
export const ALLOWED_MATCHES = [
  "https://siltapp.io/*",
  "https://testnet.siltapp.io/*",
  ...(LOCAL_SITES ? ["http://127.0.0.1/*", "http://localhost/*"] : []),
]

/**
 * Silt Console (4.5.1). Not in the manifest's content scripts: the wallet reaches a Console site
 * only after the person allows it there (optional_host_permissions, asked for from the popup's
 * site bar), so updating is no host privilege increase. `isAllowedOrigin` stays false for these;
 * the background also checks that the site's access is granted (consoleGrant.ts).
 */
export const CONSOLE_ORIGINS = ["https://console.siltapp.io", "https://console.testnet.siltapp.io"]

/** The manifest's optional_host_permissions, exactly. */
export const CONSOLE_MATCHES = CONSOLE_ORIGINS.map((o) => `${o}/*`)

export const isConsoleOrigin = (origin: string): boolean => CONSOLE_ORIGINS.includes(origin)

/**
 * The Console origin a tab is on: the CONSOLE_ORIGINS entry equal to the tab's origin, compared as
 * whole strings, never a string made from the tab's address (W7, 4.5.1 point 1).
 */
export function consoleOriginOf(url: string | undefined): string | undefined {
  if (!url) return undefined
  let origin: string
  try {
    origin = new URL(url).origin
  } catch {
    return undefined
  }
  return CONSOLE_ORIGINS.find((o) => o === origin)
}

export function isAllowedOrigin(origin: string): boolean {
  if (ALLOWED_ORIGINS.includes(origin)) return true
  return LOCAL_SITES && /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/.test(origin)
}

export type ErrorCode =
  | "Rejected"
  | "Unauthorized"
  | "WrongNetwork"
  | "UnknownAccount"
  | "UnsupportedCall"
  | "BadArgs"
  | "InsufficientFee"
  | "Locked"
  | "AdvancedNotAllowed"
  | "ChainError"
  | "Dropped"

export type DappError = { code: ErrorCode; message: string }

export type DappAccount = { address: string; name?: string; kind: "v2" | "legacy" }

export type DappNetwork = {
  genesisHash: string
  name: string
  endpoint: string
  specVersion: number
}

/** What `silt.capabilities()` tells a connected site (4.5.0). */
export type DappCapabilities = {
  network: { genesisHash: string; name: string }
  specVersion: number
  /** The generic testnet path. Not in this build: always false. */
  advanced: boolean
  /** Exactly the calls this wallet signs for a site, as "Pallet.method". */
  calls: string[]
}

export type DappCall = { pallet: string; method: string; args: Record<string, unknown> }

export type SubmitRequest = {
  address: string
  genesisHash: string
  call: DappCall
  memo?: string
  /** a developer call (testnet only, 4.5.0): a call with no screen of its own */
  advanced?: boolean
}

/**
 * A site's request as the wallet queues it: `checkedSpec` is the runtime spec the wallet checked
 * it against (W7 W45-3). Set by the wallet, never taken from the page; signing refuses on another.
 */
export type QueuedSubmit = SubmitRequest & { checkedSpec: number }

export type TxStatusName =
  | "awaiting-approval"
  | "rejected"
  | "submitted"
  | "in-block"
  | "final"
  | "failed"
  | "dropped"

export type TxStatus = {
  id: string
  status: TxStatusName
  txHash?: string
  blockHash?: string
  blockNumber?: number
  fee?: string
  events?: { pallet: string; name: string; data: unknown }[]
  error?: DappError
}

export const TERMINAL: TxStatusName[] = ["final", "failed", "rejected", "dropped"]

/** Calls a site may ask the wallet to sign (WALLET-DAPP-API.md, "Calls a page may send"). */
export const DAPP_CALLS: Record<string, string[]> = {
  // 4.5.0 tier 1, batch F1: plain channel commitments, the data as 0x-hex
  Commitments: ["set_commitment_to"],
  // 4.5.0 tier 1, batch E: plain SILT transfers (transfer_all stays out: tier 2)
  Balances: ["transfer_keep_alive", "transfer_allow_death"],
  OrderBook: ["place_offer", "update_offer", "cancel_offer"],
  Staking: [
    "bond",
    "bond_extra",
    "nominate",
    "unbond",
    "withdraw_unbonded",
    "chill",
    "set_payee",
    "payout_stakers",
    // 4.5.0 tier 1, batch C
    "validate",
  ],
  SubtensorModule: [
    "stake_alpha",
    "unstake_alpha",
    "register_network",
    // 4.5.0 tier 1, batch A
    "set_reject_staking_hotkey_growth",
    "set_reject_locked_alpha",
    "clear_coldkey_swap_announcement",
    // not dispute_coldkey_swap: it freezes the account, and with no Root after block 2,592,000
    // nobody can lift that. Never from a site (W7 DISPUTE-1)
    "release_own_coldkey_swap_destination_reservation",
    // 4.5.0 tier 1, batch B (operator calls)
    "serve_axon",
    "serve_axon_tls",
    "serve_prometheus",
    "set_service",
    // 4.5.0 tier 1, batch C (set_mechanism_weights: the plain form only)
    "start_call",
    "try_associate_hotkey",
    "set_mechanism_weights",
    // 4.5.0 tier 1, batch D (identity fields are sent as text; move_stake on one subnet only)
    "set_identity",
    "set_subnet_identity",
    "move_stake",
    // 4.5.0 tier 1, batch F2 (the price is read for the review; W7 option (c))
    "burned_register",
  ],
}

/**
 * Where a site may send staking rewards (W7 W443-2, 4.4.3): to the stake ("Staked") or the
 * staking account itself ("Stash"). Another account, or nobody, is chosen in the wallet only, so a
 * page can't move a staker's future rewards away with one approval.
 */
export const SITE_PAYEES = ["Staked", "Stash"]
export const sitePayeeAllowed = (payee: unknown): boolean => {
  // no payee at all is BadArgs too, not left to fail when encoded (W7's 4.4.4 nit)
  if (payee === undefined) return false
  if (typeof payee === "string") return SITE_PAYEES.includes(payee)
  if (!payee || typeof payee !== "object") return false
  const keys = Object.keys(payee)
  return (
    keys.length === 1 &&
    SITE_PAYEES.includes(keys[0]) &&
    (payee as Record<string, unknown>)[keys[0]] == null
  )
}
export const SITE_PAYEE_TEXT =
  "Sites can only send staking rewards to your stake or to this account. To send them somewhere else, choose it in Silt Wallet."

/** DAPP_CALLS as "Pallet.method" names, for `silt.capabilities()`. */
export const dappCallNames = (): string[] =>
  Object.entries(DAPP_CALLS).flatMap(([pallet, methods]) => methods.map((m) => `${pallet}.${m}`))

export const isDappCall = (c: DappCall | undefined): boolean =>
  !!c &&
  typeof c.pallet === "string" &&
  typeof c.method === "string" &&
  Object.hasOwn(DAPP_CALLS, c.pallet) &&
  DAPP_CALLS[c.pallet].includes(c.method) &&
  !!c.args &&
  typeof c.args === "object" &&
  !Array.isArray(c.args)

/**
 * Page args → codec args: amounts arrive as decimal strings (WALLET-DAPP-API.md "Units") and the
 * codec wants integers, so every all-digit string becomes a BigInt. SS58 addresses and variant
 * names always contain letters, so nothing else changes.
 */
export function toCodecArgs(value: unknown): unknown {
  if (typeof value === "string" && /^\d+$/.test(value)) return BigInt(value)
  if (Array.isArray(value)) return value.map(toCodecArgs)
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toCodecArgs(v)]))
  return value
}

/** Decoded values → JSON for the page: BigInts and big numbers become decimal strings. */
export function toPageJson(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString()
  if (value instanceof Uint8Array)
    return `0x${Array.from(value, (b) => b.toString(16).padStart(2, "0")).join("")}`
  if (Array.isArray(value)) return value.map(toPageJson)
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toPageJson(v)]))
  return value
}

/** page ⇄ content-script ⇄ background messages */
export type PageRequest = {
  source: typeof PAGE_SOURCE
  id: number
  method:
    | "enable"
    | "accounts.get"
    | "accounts.subscribe"
    | "network"
    | "capabilities"
    | "network.subscribe"
    | "unsubscribe"
    | "submit"
  params?: unknown
}

export type ContentReply = {
  source: typeof CONTENT_SOURCE
  id: number
  result?: unknown
  error?: DappError
  /** a subscription value, or a submit status before the last one */
  event?: unknown
}
