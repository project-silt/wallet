import type { SubDTaoToken, SubDTaoTokenIdSpecs } from "./SubstrateDTaoToken"
import type { SubNativeToken, SubNativeTokenIdSpecs } from "./SubstrateNativeToken"

export type Token = SubNativeToken | SubDTaoToken

export type TokenId = Token["id"]

export type TokenList = Record<TokenId, Token>

export type TokenType = Token["type"]

export type TokenIdSpecs<T extends TokenType> = T extends "substrate-dtao"
  ? SubDTaoTokenIdSpecs
  : T extends "substrate-native"
    ? SubNativeTokenIdSpecs
    : never
