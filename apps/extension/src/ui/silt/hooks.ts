// SPDX-License-Identifier: GPL-3.0-or-later
import { loadSiltCore } from "@common/siltCore"
import type { Account } from "@talismn/keyring"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { api } from "../api"
import { SiltClient } from "./chain/client"
import * as reads from "./chain/reads"
import * as staking from "./chain/staking"
import { type Network, readNetwork, readSettings, type WalletSettings } from "./settings"

/** Re-read a chrome.storage.local value whenever it changes. */
function useStorage<T>(key: string, read: () => Promise<T>): T | undefined {
  const [value, setValue] = useState<T>()
  useEffect(() => {
    let live = true
    const load = () => read().then((v) => live && setValue(v))
    load()
    const onChange = (changes: Record<string, unknown>, area: string) => {
      if (area === "local" && key in changes) load()
    }
    chrome.storage.onChanged.addListener(onChange)
    return () => {
      live = false
      chrome.storage.onChanged.removeListener(onChange)
    }
  }, [key, read])
  return value
}

export const useNetwork = () => useStorage<Network>("siltNetwork", readNetwork)
export const useSettings = () => useStorage<WalletSettings>("settings", readSettings)

const readOnboarded = async () =>
  ((await chrome.storage.local.get("app")).app as { onboarded?: string } | undefined)?.onboarded ===
  "TRUE"
export const useOnboarded = () => useStorage<boolean>("app", readOnboarded)

export function useAuth(): "UNKNOWN" | "TRUE" | "FALSE" {
  const [status, setStatus] = useState<"UNKNOWN" | "TRUE" | "FALSE">("UNKNOWN")
  useEffect(() => api.authStatusSubscribe((s) => setStatus(s as "TRUE" | "FALSE")), [])
  return status
}

export function useAccounts(): Account[] | undefined {
  const [accounts, setAccounts] = useState<Account[]>()
  useEffect(() => api.accountsSubscribe(setAccounts), [])
  return accounts
}

/** The account the wallet shows: the saved selection, else the first owned or watched account. */
export function useCurrentAccount(): Account | undefined {
  const accounts = useAccounts()
  const settings = useSettings()
  const own = (accounts ?? []).filter((a) => a.type !== "contact")
  return own.find((a) => a.address === settings?.selectedAccount) ?? own[0]
}

/** How long the first answer from a node may take before the wallet says it isn't connected. */
const CONNECT_TIMEOUT = 12_000
/** How often the wallet tries again after a failed connection. */
const RECONNECT = 10_000

const clients = new Map<string, Promise<SiltClient>>()

/** One connection per node address, checked against the pinned genesis hash if any. */
export function getClient(network: Network): Promise<SiltClient> {
  const key = `${network.endpoint}|${network.genesis ?? ""}`
  let p = clients.get(key)
  if (!p) {
    p = (async () => {
      if (!network.endpoint) throw new Error("Choose a Silt node in Settings")
      const client = new SiltClient(network.endpoint, await loadSiltCore())
      let timer: ReturnType<typeof setTimeout> | undefined
      const genesis = await Promise.race([
        client.genesisHash(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            client.close()
            reject(new Error(`No answer from ${network.endpoint}`))
          }, CONNECT_TIMEOUT)
        }),
      ]).finally(() => clearTimeout(timer))
      if (network.genesis && genesis.toLowerCase() !== network.genesis.toLowerCase()) {
        client.close()
        throw new Error(`This node is on another chain (genesis ${genesis.slice(0, 10)}…)`)
      }
      return client
    })()
    p.catch(() => clients.delete(key))
    clients.set(key, p)
  }
  return p
}

export function useClient() {
  const network = useNetwork()
  return useQuery({
    queryKey: ["client", network?.endpoint, network?.genesis],
    enabled: !!network,
    queryFn: () => getClient(network!),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    // Keep trying after a failure, so the wallet reconnects on its own once the node is back.
    refetchInterval: (q) => (q.state.status === "error" ? RECONNECT : false),
  })
}

export type Connection =
  | { state: "no-node"; network?: Network }
  | { state: "connecting"; network?: Network }
  | { state: "connected"; network: Network }
  | { state: "offline"; network: Network; reason: string }

/**
 * Whether the wallet can read the chain right now. "offline" covers a node that can't be reached,
 * one on another chain, and a connection that dropped (the block poll fails).
 */
export function useConnection(): Connection {
  const network = useNetwork()
  const client = useClient()
  const info = useChainInfo()
  if (!network) return { state: "connecting" }
  if (!network.endpoint) return { state: "no-node", network }
  if (client.error) return { state: "offline", network, reason: client.error.message }
  if (info.error) return { state: "offline", network, reason: info.error.message }
  if (!client.data || !info.data) return { state: "connecting", network }
  return { state: "connected", network }
}

const POLL = 6_000

function useChainQuery<T>(
  name: string,
  args: unknown[],
  fn: (c: SiltClient) => Promise<T>,
  enabled = true
) {
  const { data: client } = useClient()
  return useQuery({
    queryKey: [name, client?.endpoint, ...args],
    enabled: !!client && enabled,
    queryFn: () => fn(client!),
    refetchInterval: POLL,
  })
}

export const useChainInfo = () =>
  useChainQuery("chainInfo", [], async (c) => {
    const [best, finalized, rt] = await Promise.all([
      c.bestNumber(),
      c.finalizedNumber(),
      c.runtime(),
    ])
    return { best, finalized, spec: rt.specVersion, genesis: await c.genesisHash() }
  })
export const useBalance = (address?: string) =>
  useChainQuery("balance", [address], (c) => reads.siltBalance(c, address!), !!address)
export const usePositions = (address?: string) =>
  useChainQuery("positions", [address], (c) => reads.alphaPositions(c, address!), !!address)
export const useSubnets = () => useChainQuery("subnets", [], (c) => reads.subnets(c))
export const useBook = (netuid?: number) =>
  useChainQuery("book", [netuid], (c) => reads.orderBook(c, netuid!), netuid !== undefined)
export const useLastPrice = (netuid?: number) =>
  useChainQuery("last", [netuid], (c) => reads.lastPrice(c, netuid!), netuid !== undefined)
export const useLastPrices = (netuids: number[]) =>
  useChainQuery("lastPrices", [netuids.join(",")], async (c) =>
    Object.fromEntries(
      await Promise.all(netuids.map(async (n) => [n, await reads.lastPrice(c, n)] as const))
    )
  )
export const useOffers = (address?: string) =>
  useChainQuery("offers", [address], (c) => reads.offersOf(c, address!), !!address)
export const useMarketRules = () => useChainQuery("marketRules", [], (c) => reads.marketRules(c))
export const useHotkeys = (netuid?: number) =>
  useChainQuery("hotkeys", [netuid], (c) => reads.subnetHotkeys(c, netuid!), netuid !== undefined)
export const useLegacySigning = (address?: string, isLegacy = false) =>
  useChainQuery(
    "legacySigning",
    [address],
    (c) => reads.legacySigning(c, address!),
    !!address && isLegacy
  )

// ---- NPoS staking (D4) ----
export const useStakingChain = () =>
  useChainQuery("stakingChain", [], (c) => staking.stakingChain(c))
export const useStakingAccount = (address?: string, era?: number) =>
  useChainQuery(
    "stakingAccount",
    [address, era],
    (c) => staking.stakingAccount(c, address!, era!),
    !!address && era !== undefined
  )
export const useValidators = (era?: number) =>
  useChainQuery("validators", [era], (c) => staking.validators(c, era!), era !== undefined)
export const useEraRewards = (address?: string, check?: string[], era?: number) =>
  useChainQuery(
    "eraRewards",
    [address, (check ?? []).join(","), era],
    (c) => staking.eraRewards(c, address!, check!, era!),
    !!address && !!check && era !== undefined
  )
export const useRegistrationCost = () =>
  useChainQuery("registrationCost", [], (c) => reads.registrationCost(c))
