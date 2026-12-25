import { bind, type StateObservable } from "@react-rxjs/core"
import type {
  DotNetwork,
  DotNetworkId,
  Network,
  NetworkId,
  NetworkOfPlatform,
  NetworkPlatform,
  Token,
  TokenId,
  TokenOfPlatform,
  TokenOfType,
  TokenType,
} from "@talismn/chaindata-provider"
import { parseSubDTaoTokenId, subDTaoTokenId } from "@talismn/chaindata-provider"
import { getSharedObservable } from "@talismn/util"
import { subnets } from "@ui/silt/chain/reads"
import { LIVE } from "@ui/silt/live"
import { pollChain, siltConnection$, siltNetwork$ } from "@ui/silt/streams"
import { alphaToken, nativeToken, toNetwork } from "@ui/silt/tokens"
import { keyBy } from "lodash-es"
import {
  BehaviorSubject,
  combineLatest,
  filter,
  map,
  type Observable,
  of,
  shareReplay,
  startWith,
  switchMap,
} from "rxjs"

import { debugObservable } from "./util/debugObservable"

type PlatformFilter = NetworkPlatform | "all"

type NetworkOf<P extends PlatformFilter> = P extends NetworkPlatform
  ? NetworkOfPlatform<P>
  : Network

type TokenOf<P extends PlatformFilter> = P extends NetworkPlatform ? TokenOfPlatform<P> : Token

export type ChaindataQueryOptions<P extends PlatformFilter = "all"> = Partial<{
  platform: P
  activeOnly: boolean
  includeTestnets: boolean
}>

const ALL: Required<ChaindataQueryOptions> = {
  platform: "all",
  activeOnly: false,
  includeTestnets: true,
}

// One network: the one in use. It appears once its genesis hash is known, so no screen can name
// a chain the wallet hasn't identified.
const allNetworks$ = siltNetwork$.pipe(
  switchMap(
    (network): Observable<Network[]> =>
      network.genesis
        ? of([toNetwork(network, network.genesis as `0x${string}`)])
        : // no network until its chain is known: pages show "Connecting to Silt…", not a blank
          // page waiting (mainnet before its checks never connects at all)
          siltConnection$.pipe(
            filter((c) => c.status === "success" && c.data.network.endpoint === network.endpoint),
            map((c) => [toNetwork(network, c.data!.genesis)]),
            startWith([] as Network[])
          )
  ),
  debugObservable("allNetworks$"),
  shareReplay(1)
)

const filterByPlatform =
  <P extends PlatformFilter, T extends { platform: NetworkPlatform }>(platform: P) =>
  (item: T): boolean =>
    !platform || platform === "all" || item.platform === platform
const filterIncludeTestnets = (includeTestnets: boolean) => (item: { isTestnet?: boolean }) =>
  includeTestnets || !item.isTestnet

export const [useNetworks, getNetworks$] = bind((options?: ChaindataQueryOptions) => {
  // argument is an object, need to cache the output observable
  return getSharedObservable("getNetworks$", options, (opts) => {
    const { platform, includeTestnets } = { ...ALL, ...opts }
    return allNetworks$.pipe(
      map((networks) => networks.filter(filterByPlatform(platform))),
      map((networks) => networks.filter(filterIncludeTestnets(includeTestnets))),
      debugObservable("getNetworks$")
    )
  })
}) as [
  <P extends PlatformFilter>(options?: ChaindataQueryOptions<P>) => NetworkOf<P>[],
  <P extends PlatformFilter>(options?: ChaindataQueryOptions<P>) => StateObservable<NetworkOf<P>[]>,
]

export const [useNetworksMapById, getNetworksMapById$] = bind((options: ChaindataQueryOptions) => {
  return getSharedObservable("getNetworksMapById$", options, (opts) => {
    return getNetworks$(opts).pipe(map((networks) => keyBy(networks, (n) => n.id)))
  })
}) as [
  <P extends PlatformFilter>(options?: ChaindataQueryOptions<P>) => Record<NetworkId, NetworkOf<P>>,
  <P extends PlatformFilter>(
    options?: ChaindataQueryOptions<P>
  ) => StateObservable<Record<NetworkId, NetworkOf<P>>>,
]

export const [useNetworkById, getNetworkById$] = bind(
  (id: NetworkId | null | undefined, platform?: NetworkPlatform) =>
    getNetworksMapById$().pipe(
      map((networksById): Network | null => {
        const network = networksById[id ?? ""] || null
        return network && (!platform || network.platform === platform) ? network : null
      })
    )
) as [
  // allows forcing platform output type when calling the hook like useNetwork<"ethereum">(id)
  // TODO change this to a PlatformFilter optional arg, and actually check it
  <
    P extends NetworkPlatform | undefined,
    R extends P extends NetworkPlatform ? NetworkOfPlatform<P> : Network,
  >(
    id: NetworkId | null | undefined,
    platform?: P
  ) => R | null,
  <
    P extends NetworkPlatform | undefined,
    R extends P extends NetworkPlatform ? NetworkOfPlatform<P> : Network,
  >(
    id: NetworkId | null | undefined,
    platform?: P
  ) => StateObservable<R | null>,
]

const [_useNetworksMapByGenesisHash, getNetworksMapByGenesisHash$] = bind(
  (options?: Omit<ChaindataQueryOptions, "platform">) => {
    return getSharedObservable("getNetworksMapByGenesisHash$", options, (opts) => {
      return getNetworks$({ platform: "polkadot", ...opts }).pipe(
        map((networks) => keyBy(networks, "genesisHash"))
      )
    })
  }
)

export const [useNetworkByGenesisHash, getNetworkByGenesisHash$] = bind(
  (genesisHash: `0x${string}` | null | undefined) =>
    getNetworksMapByGenesisHash$().pipe(
      map(
        (networksByGenesisHash): DotNetwork | null =>
          networksByGenesisHash[genesisHash ?? "#"] ?? null
      )
    )
)

/**
 * prefer either useNetworkById or useNetworkByGenesisHash
 * @param idOrGenesisHash
 * @returns
 */
export const useAnyNetwork = (idOrGenesisHash: NetworkId | `0x${string}` | null | undefined) => {
  const networkById = useNetworkById(idOrGenesisHash)
  const networkByGenesisHash = useNetworkByGenesisHash(idOrGenesisHash as `0x${string}`)
  return networkById ?? networkByGenesisHash ?? null
}

export const useDotNetwork = (id: DotNetworkId | `0x${string}` | null | undefined) => {
  const network1 = useNetworkById(id, "polkadot")
  const network2 = useNetworkByGenesisHash(id as `0x${string}`)
  return network1 ?? network2 ?? null
}

/** The subnets of the network in use. While loading or failed, its status says so. */
export const [useSubnetsState, subnets$] = bind(
  pollChain(
    ({ client, network }) => subnets(client).then((list) => ({ networkId: network.id, list })),
    LIVE.figures
  ).pipe(shareReplay({ bufferSize: 1, refCount: true })),
  { status: "loading" }
)

// SILT is always there. Subnet tokens appear once the chain has listed the subnets.
const baseTokens$ = combineLatest([allNetworks$, subnets$]).pipe(
  map(([networks, subnetsState]) =>
    networks.flatMap((network): Token[] => [
      nativeToken(network),
      ...(subnetsState.data?.networkId === network.id
        ? subnetsState.data.list.map((subnet) => alphaToken(network, subnet))
        : []),
    ])
  )
)

/** A token per staked position, as Talisman has: the balances stream registers them. */
const stakedTokenIds$ = new BehaviorSubject<string[]>([])

export const registerStakedTokens = (ids: string[]) => {
  const missing = ids.filter((id) => !stakedTokenIds$.value.includes(id))
  if (missing.length) stakedTokenIds$.next([...stakedTokenIds$.value, ...missing])
}

const allTokens$ = combineLatest([baseTokens$, stakedTokenIds$]).pipe(
  map(([tokens, stakedIds]) => [
    ...tokens,
    ...stakedIds.flatMap((id): Token[] => {
      const { networkId, netuid, hotkey } = parseSubDTaoTokenId(id)
      const base = tokens.find((t) => t.id === subDTaoTokenId(networkId, netuid))
      // staked alpha has to be unstaked before it can be sent
      return base?.type === "substrate-dtao" ? [{ ...base, id, hotkey, isTransferable: false }] : []
    }),
  ]),
  debugObservable("allTokens$"),
  shareReplay(1)
)

export const [useTokens, getTokens$] = bind((options?: ChaindataQueryOptions) => {
  return getSharedObservable("getTokens$", options, (opts) => {
    const { platform, includeTestnets } = { ...ALL, ...opts }
    return allTokens$.pipe(
      map((tokens) => tokens.filter(filterByPlatform(platform))),
      switchMap((tokens) => {
        if (includeTestnets) return of(tokens)
        return getNetworksMapById$(opts).pipe(
          map((networksById) => tokens.filter((t) => !networksById[t.networkId]?.isTestnet))
        )
      }),
      debugObservable("getTokens$")
    )
  })
}) as [
  <P extends PlatformFilter>(options?: ChaindataQueryOptions<P>) => TokenOf<P>[],
  <P extends PlatformFilter>(options?: ChaindataQueryOptions<P>) => StateObservable<TokenOf<P>[]>,
]

export const [useTokensMap, getTokensMap$] = bind((options?: ChaindataQueryOptions) => {
  return getSharedObservable("getTokensMap$", options, (opts) =>
    getTokens$(opts).pipe(map((tokens) => keyBy(tokens, (t) => t.id)))
  )
}) as [
  <P extends PlatformFilter>(options?: ChaindataQueryOptions<P>) => Record<TokenId, TokenOf<P>>,
  <P extends PlatformFilter>(
    options?: ChaindataQueryOptions<P>
  ) => StateObservable<Record<TokenId, TokenOf<P>>>,
]

export const [useToken, getToken$] = bind(
  (tokenId: TokenId | null | undefined, type?: TokenType) => {
    return getTokensMap$().pipe(
      map((tokensMap): Token | null => {
        const token = (tokenId && tokensMap[tokenId ?? "#"]) || null
        return token && (!type || token.type === type) ? token : null
      })
    )
  }
) as [
  <T extends TokenType | undefined, R extends T extends TokenType ? TokenOfType<T> : Token>(
    id: TokenId | null | undefined,
    type?: T
  ) => R | null,
  <T extends TokenType | undefined, R extends T extends TokenType ? TokenOfType<T> : Token>(
    id: TokenId | null | undefined,
    type?: T
  ) => StateObservable<R | null>,
]
