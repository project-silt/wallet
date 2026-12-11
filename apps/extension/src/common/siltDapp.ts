// SPDX-License-Identifier: GPL-3.0-or-later
// The dApp connection protocol (WALLET-DAPP-API.md, plan task D8), shared by the page script, the
// content-script bridge, the background and the wallet's prompt window. Keep it dependency-free:
// the page script is bundled from this file into every allowed site.

export const DAPP_PORT = "silt-dapp"
export const PAGE_SOURCE = "silt-wallet-page"
export const CONTENT_SOURCE = "silt-wallet-content"
export const API_VERSION = "1.0.0"

/** Sites that may ask to connect (v1). Everything else is refused without a prompt. */
export const ALLOWED_ORIGINS = [
  "https://siltapp.io",
  "https://testnet.siltapp.io",
  "https://localnet.siltapp.io",
]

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
  "https://localnet.siltapp.io/*",
  ...(LOCAL_SITES ? ["http://127.0.0.1/*", "http://localhost/*"] : []),
]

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

export type DappCall = { pallet: string; method: string; args: Record<string, unknown> }

export type SubmitRequest = {
  address: string
  genesisHash: string
  call: DappCall
  memo?: string
}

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
  ],
  SubtensorModule: ["stake_alpha", "unstake_alpha", "register_network"],
}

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
