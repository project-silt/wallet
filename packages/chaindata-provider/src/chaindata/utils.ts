import type { DotNetwork, Network, NetworkPlatform } from "./networks"
import {
  parseSubDTaoTokenId,
  parseSubNativeTokenId,
  type Token,
  type TokenId,
  type TokenIdSpecs,
  type TokenType,
} from "./tokens"

export type NetworkOfPlatform<P extends NetworkPlatform> = Extract<Network, { platform: P }>

export const isNetworkDot = (network: Network | null | undefined): network is DotNetwork =>
  !!network

export const getNetworkGenesisHash = (
  network: Network | null | undefined
): DotNetwork["genesisHash"] | undefined => network?.genesisHash

export type TokenOfType<T extends TokenType> = Extract<Token, { type: T }>
export type TokenOfPlatform<P extends NetworkPlatform> = Extract<Token, { platform: P }>

export const isTokenDot = (token: Token | null | undefined): token is Token => !!token

export const isTokenOfType = <T extends TokenType>(
  token: Token | null | undefined,
  type: T
): token is TokenOfType<T> => {
  return !!token && token.type === type
}

export const isTokenInTypes = <T extends TokenType[]>(
  token: Token | null | undefined,
  types: T
): token is TokenOfType<T[number]> => {
  return types.some((type) => isTokenOfType(token, type))
}

export const isTokenSubNative = (token: Token | null | undefined) => {
  return isTokenOfType(token, "substrate-native")
}

export const isTokenSubDTao = (token: Token | null | undefined) => {
  return isTokenOfType(token, "substrate-dtao")
}

export const parseTokenId = <T extends TokenType>(tokenId: TokenId): TokenIdSpecs<T> => {
  const type = tokenId.split(":")[1] as TokenType

  switch (type) {
    case "substrate-native":
      return parseSubNativeTokenId(tokenId) as TokenIdSpecs<T>
    case "substrate-dtao":
      return parseSubDTaoTokenId(tokenId) as TokenIdSpecs<T>
    default:
      throw new Error(`Invalid TokenId: ${tokenId}`)
  }
}

export const networkIdFromTokenId = (tokenId: TokenId): Network["id"] =>
  parseTokenId(tokenId).networkId
