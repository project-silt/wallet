// SPDX-License-Identifier: GPL-3.0-or-later
import { loadSiltCore } from "@common/siltCore"
import type { Account } from "@talismn/keyring"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { api } from "../api"
import { SiltClient } from "./chain/client"
import { checkMainnet, type MainnetCheck } from "./chain/mainnet"
import * as reads from "./chain/reads"
import { fetchSignedGenesis, type SignedGenesis } from "./chain/signedGenesis"
import * as staking from "./chain/staking"
import { type ValidatorKind, validatorNames, validatorText } from "./chain/validatorNames"
import { keepSame, LIVE, type LiveKind, RETRY } from "./live"
import {
  acceptMainnet,
  assertUsable,
  MAINNET_KEY,
  mainnetLive,
  NETWORK_KEY,
  type Network,
  NO_GENESIS,
  presetOf,
  readNetwork,
  readSettings,
  readStoredNetwork,
  type WalletSettings,
} from "./settings"

/** Re-read a chrome.storage.local value whenever it changes. */
export function useStorage<T>(
  key: string | readonly string[],
  read: () => Promise<T>
): T | undefined {
  const [value, setValue] = useState<T>()
  useEffect(() => {
    let live = true
    const load = () => read().then((v) => live && setValue(v))
    load()
    const onChange = (changes: Record<string, unknown>, area: string) => {
      if (area === "local" && [key].flat().some((k) => k in changes)) load()
    }
    chrome.storage.onChanged.addListener(onChange)
    return () => {
      live = false
      chrome.storage.onChanged.removeListener(onChange)
    }
  }, [key, read])
  return value
}

const NETWORK_KEYS = [NETWORK_KEY, MAINNET_KEY] as const
export const useNetwork = () => useStorage<Network>(NETWORK_KEYS, readNetwork)
/** The saved network choice (undefined: follow mainnet) and mainnet as accepted. */
export const useNetworkChoice = () => useStorage(NETWORK_KEYS, readStoredNetwork)

/** How many open reviews or site requests keep this page on its network. */
let held = 0
const heldListeners = new Set<() => void>()
export function holdNetwork() {
  const change = (by: number) => {
    held += by
    for (const l of heldListeners) l()
  }
  change(1)
  return () => change(-1)
}

/**
 * Names the chain the wallet is on. Pages with forms are keyed on it, so whatever was typed for
 * one network is gone when the wallet moves to another (audit MS-1). It stays put while a review
 * is open: that screen says itself that the network changed, or shows the result.
 */
export function useChainKey(): string {
  const network = useNetwork()
  const reviewing = useSyncExternalStore(
    (l) => {
      heldListeners.add(l)
      return () => heldListeners.delete(l)
    },
    () => held > 0
  )
  const key = useRef("")
  const waited = useRef<{ now: boolean; chain?: string | null }>({ now: false })
  if (!reviewing && network) {
    // Mainnet accepted after a wait is not a move to another chain: while it waited the wallet
    // was on no chain and showed none of one's data. Starting the pages over then only closed
    // whatever window was open, such as the recovery words (4.4.3). So the chain accepted after
    // the wait keeps the waiting key; another network or a newer mainnet still starts over.
    const mainnet = network.id === "mainnet"
    if (mainnet && !network.pending && waited.current.now) waited.current.chain = network.genesis
    const genesis =
      network.pending || (mainnet && !!network.genesis && network.genesis === waited.current.chain)
        ? "waiting"
        : network.genesis
    waited.current.now = mainnet && !!network.pending
    key.current = `${network.id} ${genesis} ${network.endpoint}`
  }
  return key.current
}

/** How often an open wallet asks whether mainnet has started. */
const MAINNET_POLL = 60_000
/** How often it looks for a newer signed genesis hash once mainnet is live (audit SG-5). */
const RESTART_POLL = 24 * 60 * 60_000

/** Run the mainnet checks on a fresh connection, so nothing an earlier one said is relied on. */
async function checkServer(signed: SignedGenesis | undefined): Promise<MainnetCheck> {
  const client = new SiltClient(presetOf("mainnet").endpoint, await loadSiltCore())
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      checkMainnet(client, { signed, notThese: [presetOf("testnet").genesis ?? ""] }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("No answer")), 30_000)
      }),
    ])
  } finally {
    clearTimeout(timer)
    client.close()
  }
}

/**
 * Until mainnet has passed its checks, look for it about once a minute: the signed genesis hash
 * and the server. Accepting it moves a wallet with no other choice saved onto it (settings.ts
 * resolveNetwork). Once it is live, look for a newer signed hash when the wallet opens and daily,
 * or every minute while mainnet can't be reached. A newer one counts at once, even with a review
 * open: the chain it was prepared for is abandoned, so the review stops.
 */
export function useMainnetWatch() {
  const choice = useNetworkChoice()
  const live = !!mainnetLive(choice?.accepted)
  const connection = useConnection()
  const lost = connection.state === "offline" && connection.network.id === "mainnet"
  return useQuery({
    queryKey: ["mainnetWatch", live],
    enabled: !!choice,
    refetchInterval: live && !lost ? RESTART_POLL : MAINNET_POLL,
    retry: false,
    queryFn: async (): Promise<MainnetCheck | null> => {
      const signed = await fetchSignedGenesis()
      if (live) {
        if (signed) await acceptMainnet(signed, false)
        return null
      }
      const result = await checkServer(signed)
      if (result.state === "live" && !held) await acceptMainnet(result.signed, true)
      return result
    },
  })
}

/** What the last look for mainnet found, without starting another (undefined: not looked yet). */
export const useMainnetState = () =>
  useQuery<MainnetCheck | null>({ queryKey: ["mainnetWatch", false], enabled: false }).data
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
  const key = `${network.endpoint}|${network.genesis ?? ""}|${network.unchecked?.sequence ?? ""}`
  let p = clients.get(key)
  if (!p) {
    p = (async () => {
      if (!network.endpoint) throw new Error("Choose a Silt node in Settings")
      assertUsable(network)
      if (network.id === "custom" && !network.genesis) throw new Error(NO_GENESIS)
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
      // Mainnet was restarted: the new chain passes every check before anything uses it.
      if (network.unchecked) {
        const result = await checkMainnet(client, { signed: network.unchecked, notThese: [] })
        if (result.state !== "live") {
          client.close()
          throw new Error(
            result.state === "refused"
              ? `This isn't Silt mainnet: ${result.reason}`
              : "Silt isn't live yet"
          )
        }
        await acceptMainnet(result.signed, true)
      }
      return client
    })()
    p.catch(() => clients.delete(key))
    clients.set(key, p)
  }
  return p
}

/** The genesis hash a node gives, whatever chain it is on. */
export async function readGenesis(endpoint: string) {
  const client = new SiltClient(endpoint.trim(), await loadSiltCore())
  try {
    return await client.genesisHash()
  } finally {
    client.close()
  }
}

export function useClient() {
  const network = useNetwork()
  return useQuery({
    queryKey: ["client", network?.endpoint, network?.genesis, network?.unchecked?.sequence],
    // mainnet before its checks: nothing to connect to yet (useConnection says "connecting")
    enabled: !!network && !network.pending,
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
  if (network.pending) return { state: "connecting", network }
  if (!network.endpoint) return { state: "no-node", network }
  if (client.error) return { state: "offline", network, reason: client.error.message }
  if (info.error) return { state: "offline", network, reason: info.error.message }
  if (!client.data || !info.data) return { state: "connecting", network }
  return { state: "connected", network }
}

/** How often each read below runs (live.ts): own numbers quick, figures every 30 s, slow ones every minute. */
export const CHAIN_QUERY_KIND: Record<string, LiveKind> = {
  chainInfo: "own",
  balance: "own",
  onChain: "own",
  positions: "own",
  offers: "own",
  stakingAccount: "own",
  legacySigning: "own",
  subnets: "figures",
  book: "figures",
  last: "figures",
  lastPrices: "figures",
  marketRules: "figures",
  hotkeys: "figures",
  stakingChain: "figures",
  validators: "figures",
  eraRewards: "slow",
  registration: "slow",
  heightOffset: "slow",
}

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
    refetchInterval: LIVE[CHAIN_QUERY_KIND[name] ?? "own"],
    ...RETRY,
    structuralSharing: keepSame as (old: unknown, next: unknown) => unknown,
  })
}

/**
 * Whether a block this wallet saw a transaction in is final: "waiting" until the finalized head
 * reaches it, then "final", or "replaced" if another block took its place.
 */
export function useFinality(block?: { number: number; hash: string }) {
  const { data: client } = useClient()
  return useQuery({
    queryKey: ["finality", client?.endpoint, block?.hash],
    enabled: !!client && !!block,
    refetchInterval: (q) =>
      q.state.data === "final" || q.state.data === "replaced" ? false : 3000,
    queryFn: async (): Promise<"waiting" | "final" | "replaced"> => {
      const head = await client!.call<string>("chain_getFinalizedHead", [])
      const header = await client!.call<{ number: string }>("chain_getHeader", [head])
      if (Number.parseInt(header.number, 16) < block!.number) return "waiting"
      const hash = await client!.call<string>("chain_getBlockHash", [block!.number])
      return hash === block!.hash ? "final" : "replaced"
    },
  }).data
}

/** SiltHeightOffset of the network in use (BH-5). */
export const useHeightOffset = () => useChainQuery("heightOffset", [], reads.heightOffset)

/**
 * A block number of the network in use, as people see it: chain height + SiltHeightOffset, the
 * same numbering as Siltapp (BH-5). Undefined until the offset is read, and for a number from
 * another network (`networkId` given and not the one in use), so a raw height is never shown.
 */
export function useShownBlock(raw: number | string | undefined, networkId?: string) {
  const network = useNetwork()
  const offset = useHeightOffset().data
  return reads.shownBlock(raw, offset, { of: networkId, inUse: network?.id })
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
/** Whether the chain knows an account, and the SILT it holds there. */
export const useAccountOnChain = (address?: string) =>
  useChainQuery("onChain", [address], (c) => reads.accountOnChain(c, address!), !!address)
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
/** What each validator is called, read from the chain. Names change rarely. */
export function useValidatorLabels(accounts: string[], kind: ValidatorKind) {
  const { data: client } = useClient()
  const list = [...new Set(accounts)].sort()
  const { data, isError } = useQuery({
    queryKey: ["validatorNames", client?.endpoint, kind, list.join(",")],
    enabled: !!client && list.length > 0,
    staleTime: 300_000,
    queryFn: () => validatorNames(client!, list, kind),
  })
  return (account: string) => (data || isError ? validatorText(account, data?.[account]) : "…")
}
/** siltapp's indexer, for the network in use. Undefined data: none, or it can't be reached. */
export function useIndexer<T>(path: string, enabled = true) {
  const network = useNetwork()
  return useQuery({
    queryKey: ["indexer", network?.indexer, path],
    enabled: !!network?.indexer && enabled,
    refetchInterval: LIVE.figures,
    ...RETRY,
    structuralSharing: keepSame as (old: unknown, next: unknown) => unknown,
    queryFn: async () => {
      // The indexer must be following the same chain as the wallet.
      const read = async (p: string) => {
        const res = await fetch(`${network!.indexer}/v1/${p}`)
        if (!res.ok) throw new Error(`Siltapp's indexer answered ${res.status}`)
        return res.json()
      }
      const [status, body] = await Promise.all([read("status"), read(path)])
      if (network!.genesis && status.genesis !== network!.genesis)
        throw new Error("Siltapp's indexer follows another chain")
      return body as T
    },
  })
}

export const useRegistration = () => useChainQuery("registration", [], (c) => reads.registration(c))
