// SPDX-License-Identifier: GPL-3.0-or-later
// Wallet-page settings kept in extension storage: which Silt node to use, and a local log of
// transactions this wallet sent (Silt v2 has no public indexer yet).

export type Network = {
  id: "mainnet" | "testnet" | "local" | "custom"
  name: string
  /** WebSocket JSON-RPC endpoint of a Silt v2 node */
  endpoint: string
  /** expected genesis hash; when set, the wallet refuses a node on another chain */
  genesis: string | null
  /** Silt history API (account activity up to block 400,000) */
  history: string
  /** block explorer */
  explorer: string
}

export const PRESETS: Network[] = [
  {
    id: "mainnet",
    name: "Silt mainnet (v2)",
    // Published with the signed v2 genesis; until then Settings asks for a node.
    endpoint: "",
    genesis: null,
    history: "https://rpc.siltnetwork.org/history/v1",
    explorer: "https://siltapp.io",
  },
  {
    id: "testnet",
    name: "Silt testnet (v2)",
    endpoint: "wss://testnet-rpc.siltnetwork.org",
    // The testnet re-created on Dec 11 2026; the wallet refuses a node on another chain.
    genesis: "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534",
    history: "https://rpc.siltnetwork.org/history/v1",
    explorer: "https://testnet.siltapp.io",
  },
  {
    id: "local",
    name: "Local node",
    endpoint: "ws://127.0.0.1:9944",
    genesis: null,
    history: "https://rpc.siltnetwork.org/history/v1",
    explorer: "https://siltapp.io",
  },
]

const NETWORK_KEY = "siltNetwork"
const ACTIVITY_KEY = "siltActivity"

/**
 * The network a new wallet uses. Testnet until the signed v2 genesis is published; the launch
 * version fills in the mainnet preset and switches this to "mainnet".
 */
export const DEFAULT_NETWORK: Network["id"] = "testnet"

export const presetOf = (id: Network["id"]) => PRESETS.find((p) => p.id === id)

/** The network the wallet uses: the saved choice, else the default. */
export function resolveNetwork(stored: Network | undefined): Network {
  const fallback = presetOf(DEFAULT_NETWORK) ?? PRESETS[0]
  if (!stored) return fallback
  // Earlier versions saved the mainnet preset with no node (mainnet isn't live yet), and the
  // preset of a testnet that has since been re-created. Both now mean today's preset.
  const preset = presetOf(stored.id)
  if (stored.id === "mainnet" && !stored.endpoint) return preset?.endpoint ? preset : fallback
  if (stored.id === "testnet" && preset && stored.genesis !== preset.genesis) return preset
  return stored
}

export async function readNetwork(): Promise<Network> {
  return resolveNetwork(
    (await chrome.storage.local.get(NETWORK_KEY))[NETWORK_KEY] as Network | undefined
  )
}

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
  await chrome.storage.local.set({ [NETWORK_KEY]: { ...network, endpoint } })
}

export type ActivityEntry = {
  hash: string
  genesis: string
  blockNumber: number
  blockHash: string
  title: string
  ok: boolean
  error?: string
  fee?: string
  at: number
}

export async function readActivity(address: string): Promise<ActivityEntry[]> {
  const all = ((await chrome.storage.local.get(ACTIVITY_KEY))[ACTIVITY_KEY] ?? {}) as Record<
    string,
    ActivityEntry[]
  >
  return all[address] ?? []
}

export async function recordActivity(address: string, entry: ActivityEntry) {
  const all = ((await chrome.storage.local.get(ACTIVITY_KEY))[ACTIVITY_KEY] ?? {}) as Record<
    string,
    ActivityEntry[]
  >
  all[address] = [entry, ...(all[address] ?? [])].slice(0, 200)
  await chrome.storage.local.set({ [ACTIVITY_KEY]: all })
}

export type WalletSettings = {
  hideBalances: boolean
  selectedAccount?: string
  autoLockMinutes: number
  developerMode: boolean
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
