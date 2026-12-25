// SPDX-License-Identifier: GPL-3.0-or-later
// Wallet-page settings kept in extension storage: which Silt node to use, and a local log of
// transactions this wallet sent (Activity adds siltapp's indexer to it: activity.ts).

import type { Transfer } from "./chain/describe"
import type { SignedGenesis } from "./chain/signedGenesis"

export type Network = {
  id: "mainnet" | "testnet" | "local" | "custom"
  name: string
  /** WebSocket JSON-RPC endpoint of a Silt v2 node */
  endpoint: string
  /** expected genesis hash; when set, the wallet refuses a node on another chain */
  genesis: string | null
  /** siltapp's v2 indexer: activity and rewards paid. */
  indexer?: string
  /** block explorer */
  explorer: string
  /** mainnet was restarted and the new chain still has to pass its checks (see AcceptedMainnet) */
  unchecked?: SignedGenesis
  /** mainnet before it passed its checks: nothing connects to it, the wallet says "Connecting" */
  pending?: boolean
}

export const PRESETS: Network[] = [
  {
    id: "mainnet",
    name: "Silt mainnet",
    endpoint: "wss://rpc.siltnetwork.org",
    // From the file Lee signs on launch morning; nothing connects without it.
    genesis: null,
    // Used only while it reports this same chain (hooks.ts useIndexer).
    indexer: "https://siltapp.io/market",
    explorer: "https://siltapp.io",
  },
  {
    id: "testnet",
    name: "Silt testnet",
    endpoint: "wss://testnet-rpc.siltnetwork.org",
    // The testnet re-created on Dec 11 2026; the wallet refuses a node on another chain.
    genesis: "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534",
    indexer: "https://testnet.siltapp.io/market",
    explorer: "https://testnet.siltapp.io",
  },
  {
    id: "local",
    name: "Local node",
    endpoint: "ws://127.0.0.1:9944",
    genesis: null,
    explorer: "https://siltapp.io",
  },
]

export const NETWORK_KEY = "siltNetwork"
/** The custom node, kept apart so choosing another network and back doesn't lose it. */
export const CUSTOM_KEY = "siltCustomNode"
export const MAINNET_KEY = "siltMainnet"
export const ACTIVITY_KEY = "siltActivity"

/** Mainnet as this wallet accepted it: the genesis hash Lee signed (chain/signedGenesis.ts). */
export type AcceptedMainnet = {
  genesis: string
  sequence: number
  at: number
  /** the user has seen the notice about it */
  noticed?: boolean
  /** it replaced an earlier one: mainnet was restarted */
  restarted?: boolean
  /** a replacement whose chain hasn't been checked yet; nothing connects to it before that */
  unchecked?: SignedGenesis
}

export const presetOf = (id: Network["id"]) => PRESETS.find((p) => p.id === id) as Network

/** Mainnet's genesis hash, if this wallet has accepted one. */
export const mainnetLive = (accepted: AcceptedMainnet | undefined): string | undefined =>
  accepted && accepted.sequence > 0 ? accepted.genesis : undefined

/** Whether a chain is Silt mainnet, as this wallet accepted it. */
export async function isMainnet(genesis: string): Promise<boolean> {
  const live = mainnetLive((await readStoredNetwork()).accepted)
  return !!live && live.toLowerCase() === genesis.toLowerCase()
}

/**
 * The network in use. Pages and the background both come through here (W7 MC-2), so neither can
 * call a chain "mainnet" before it passed the checks. With no choice saved, or mainnet chosen, it
 * is mainnet: "pending" until mainnet passed its checks, and nothing connects to it until then.
 * The testnet is only ever a choice made in Settings → Network.
 */
export function resolveNetwork(stored: Network | undefined, accepted?: AcceptedMainnet): Network {
  if (!stored || stored.id === "mainnet") {
    const genesis = mainnetLive(accepted)
    if (!genesis) return { ...presetOf("mainnet"), pending: true }
    const unchecked = accepted?.unchecked
    return { ...presetOf("mainnet"), genesis, ...(unchecked && { unchecked }) }
  }
  // The testnet preset can be re-created: a saved copy always means today's.
  if (stored.id === "testnet") return presetOf("testnet")
  // a custom node saved before 4.4 could have any explorer: links only to an https one
  return isHttps(stored.explorer ?? "") ? stored : { ...stored, explorer: "" }
}

export const EXPLORER_HTTPS = "The explorer address starts with https://"
const isHttps = (url: string) => {
  try {
    return new URL(url).protocol === "https:"
  } catch {
    return false
  }
}

export async function readStoredNetwork() {
  const s = await chrome.storage.local.get([NETWORK_KEY, MAINNET_KEY])
  return {
    stored: s[NETWORK_KEY] as Network | undefined,
    accepted: s[MAINNET_KEY] as AcceptedMainnet | undefined,
  }
}

export async function readNetwork(): Promise<Network> {
  const { stored, accepted } = await readStoredNetwork()
  return resolveNetwork(stored, accepted)
}

/**
 * What to keep when a signed genesis hash comes in. The first one is kept once its chain passed
 * every check. After that only a higher sequence changes anything (audit SG-5): the same or a
 * lower one is ignored, whatever hash it names.
 */
export function nextAccepted(
  now: AcceptedMainnet | undefined,
  signed: SignedGenesis,
  checked: boolean,
  at = Date.now()
): AcceptedMainnet | undefined {
  const { genesis, sequence } = signed
  if (!mainnetLive(now)) return checked ? { genesis, sequence, at } : undefined
  if (!now || sequence < now.sequence) return undefined
  if (sequence === now.sequence)
    return checked && now.unchecked && genesis === now.genesis
      ? { ...now, unchecked: undefined }
      : undefined
  // The same chain signed again. If it still has to pass its checks, it is against this file.
  if (genesis === now.genesis)
    return { ...now, sequence, unchecked: now.unchecked && !checked ? signed : undefined }
  return { genesis, sequence, at, restarted: true, ...(!checked && { unchecked: signed }) }
}

export async function acceptMainnet(signed: SignedGenesis, checked: boolean) {
  const next = nextAccepted((await readStoredNetwork()).accepted, signed, checked)
  if (next) await chrome.storage.local.set({ [MAINNET_KEY]: next })
}

export async function dismissMainnetNotice() {
  const { accepted } = await readStoredNetwork()
  if (accepted) await chrome.storage.local.set({ [MAINNET_KEY]: { ...accepted, noticed: true } })
}

/** What the wallet says while it can't use the network yet, or for a while can't reach it. */
export const CONNECTING = "Connecting to Silt…"

/** A pending mainnet has no genesis hash to hold a node to: nothing may connect to it. */
export function assertUsable(network: Pick<Network, "id" | "genesis" | "pending">) {
  if (network.pending || (network.id === "mainnet" && !network.genesis)) throw new Error(CONNECTING)
}

/** A custom node is only used on the chain the user confirmed (audit SD-6). */
export const NO_GENESIS =
  "Confirm which chain this node is on: open Settings, Network, and save it again."

export async function writeNetwork(network: Network) {
  const endpoint = network.endpoint.trim()
  if (endpoint && !/^wss?:\/\//.test(endpoint))
    throw new Error("The node address starts with wss:// or ws://")
  if (endpoint.startsWith("ws://") && !/^ws:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(endpoint))
    throw new Error(
      "Use wss:// for a remote node. Plain ws:// is only for a node on this computer."
    )
  if (network.genesis && !/^0x[0-9a-f]{64}$/i.test(network.genesis))
    throw new Error("The genesis hash is 0x followed by 64 hex characters")
  if (network.id === "custom" && !network.genesis) throw new Error(NO_GENESIS)
  const explorer = network.explorer.trim()
  // the wallet builds links from it: only https (W7, F-5)
  if (explorer && !isHttps(explorer)) throw new Error(EXPLORER_HTTPS)
  const saved = { ...network, endpoint, explorer }
  await chrome.storage.local.set({
    [NETWORK_KEY]: saved,
    ...(network.id === "custom" && { [CUSTOM_KEY]: saved }),
  })
}

/** Choose a built-in network. The custom node stays saved for when it is chosen again. */
export const choosePreset = (id: "mainnet" | "testnet" | "local") => writeNetwork(presetOf(id))

/** The custom node saved last, if any (from 4.4 on; earlier ones only in the network setting). */
export async function readCustomNode(): Promise<Network | undefined> {
  const s = await chrome.storage.local.get([CUSTOM_KEY, NETWORK_KEY])
  const custom = s[CUSTOM_KEY] as Network | undefined
  const current = s[NETWORK_KEY] as Network | undefined
  return custom ?? (current?.id === "custom" ? current : undefined)
}

/**
 * "pending": given to the node, result not known yet. "unread": in a block, but the wallet
 * couldn't read whether it succeeded. "expired": never in a block, nothing was paid.
 * "unknown": the wallet could no longer look it up.
 */
export type ActivityStatus = "pending" | "in-block" | "failed" | "unread" | "expired" | "unknown"

export type ActivityEntry = {
  hash: string
  genesis: string
  blockNumber?: number
  blockHash?: string
  title: string
  status?: ActivityStatus
  /** entries written before 4.2 have this and no status */
  ok?: boolean
  error?: string
  fee?: string
  /** the website request it was sent for */
  request?: string
  /** a plain transfer: what the list shows as its amount */
  transfer?: Transfer
  at: number
}

export const activityStatus = (e: ActivityEntry): ActivityStatus =>
  e.status ?? (e.ok ? "in-block" : "failed")

type Activity = Record<string, ActivityEntry[]>

export async function readActivity(address: string): Promise<ActivityEntry[]> {
  const all = ((await chrome.storage.local.get(ACTIVITY_KEY))[ACTIVITY_KEY] ?? {}) as Activity
  return all[address] ?? []
}

/** A transaction given to the node whose result isn't known yet. At most one per account. */
export type Sent = {
  hash: `0x${string}`
  xt: `0x${string}`
  signer: string
  genesis: string
  title: string
  /** the website request it was sent for */
  request?: string
  /** a plain transfer: what the list shows as its amount */
  transfer?: Transfer
  /** the first and last block it can be in */
  from: number
  until: number
}

const SENT_KEY = "siltSent"
const sentId = (genesis: string, address: string) => `${genesis}:${address}`
const readAllSent = async () =>
  ((await chrome.storage.local.get(SENT_KEY))[SENT_KEY] ?? {}) as Record<string, Sent>

export const readSent = async (genesis: string, address: string): Promise<Sent | undefined> =>
  (await readAllSent())[sentId(genesis, address)]

/**
 * Changes the waiting transactions and Activity together, in one write: closing the wallet can't
 * leave one without the other (audit RS-4). One writer at a time, across every open page.
 */
const changeNotes = (change: (sent: Record<string, Sent>, activity: Activity) => void) =>
  navigator.locks.request(SENT_KEY, async () => {
    const sent = await readAllSent()
    const activity = ((await chrome.storage.local.get(ACTIVITY_KEY))[ACTIVITY_KEY] ??
      {}) as Activity
    change(sent, activity)
    await chrome.storage.local.set({ [SENT_KEY]: sent, [ACTIVITY_KEY]: activity })
  })

export const STILL_SENDING =
  "An earlier transaction from this account is still being confirmed. Wait for its result before sending another."

const entryOf = (sent: Sent): ActivityEntry => ({
  hash: sent.hash,
  genesis: sent.genesis,
  title: sent.title,
  ...(sent.request && { request: sent.request }),
  ...(sent.transfer && { transfer: sent.transfer }),
  status: "pending",
  at: Date.now(),
})

/** Rejects if another one is still waiting for its result: that is what stops a second payment. */
export const recordSent = (sent: Sent) =>
  changeNotes((all, activity) => {
    const id = sentId(sent.genesis, sent.signer)
    if (all[id]) throw new Error(STILL_SENDING)
    all[id] = sent
    activity[sent.signer] = [entryOf(sent), ...(activity[sent.signer] ?? [])].slice(0, 200)
  })

/** It stops waiting, and Activity says what became of it. */
export const recordResult = (
  sent: Sent,
  result: Pick<ActivityEntry, "blockNumber" | "blockHash" | "error" | "fee"> & {
    status: ActivityStatus
  }
) =>
  changeNotes((all, activity) => {
    const id = sentId(sent.genesis, sent.signer)
    if (all[id]?.hash === sent.hash) delete all[id]
    const list = activity[sent.signer] ?? []
    const before = list.find((e) => e.hash === sent.hash)
    // Another open page may already have read the real outcome.
    if (before && ["in-block", "failed"].includes(activityStatus(before))) return
    const entry = { ...(before ?? entryOf(sent)), ...result }
    activity[sent.signer] = before
      ? list.map((e) => (e === before ? entry : e))
      : [entry, ...list].slice(0, 200)
  })

/** The node turned it down: it was never sent, so nothing is kept. */
export const forgetSent = (sent: Sent) =>
  changeNotes((all, activity) => {
    const id = sentId(sent.genesis, sent.signer)
    if (all[id]?.hash === sent.hash) delete all[id]
    activity[sent.signer] = (activity[sent.signer] ?? []).filter((e) => e.hash !== sent.hash)
  })

export type WalletSettings = {
  hideBalances: boolean
  selectedAccount?: string
  autoLockMinutes: number
  developerMode: boolean
  /** the full order form, book and recent trades, instead of the simple buy and sell */
  advancedTrade?: boolean
  /** accounts whose "Start earning" card was dismissed */
  earnDismissed?: string[]
}

export async function readSettings(): Promise<WalletSettings> {
  const s = (await chrome.storage.local.get("settings")).settings as
    | Partial<WalletSettings>
    | undefined
  return { hideBalances: false, autoLockMinutes: 15, developerMode: false, ...s }
}

/** The background's settings store watches this key (auto-lock timer). */
export async function updateSettings(change: Partial<WalletSettings>) {
  await chrome.storage.local.set({ settings: { ...(await readSettings()), ...change } })
}
