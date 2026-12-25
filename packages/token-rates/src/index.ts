// Adapted from Talisman's @talismn/token-rates v3.7.1 (GPL-3.0-or-later). Silt Wallet looks up no
// market prices: every value is shown in SILT, from the last trade on Silt's own order books.
import type { TokenId } from "@talismn/chaindata-provider"

export const SUPPORTED_CURRENCIES = {
  silt: { name: "Silt", symbol: "SILT" },
} as const

export type TokenRatesStorage = { tokenRates: TokenRatesList }

export type TokenRatesList = Record<TokenId, TokenRates>
export type TokenRates = Record<TokenRateCurrency, TokenRateData | null>

export type TokenRateData = { price: number; marketCap?: number; change24h?: number }
export type TokenRateCurrency = keyof typeof SUPPORTED_CURRENCIES

export const newTokenRates = (): TokenRates => ({ silt: null })
