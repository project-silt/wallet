import type { Price } from "@ui/silt/chain/reads"

export type SubnetSummary = {
  netuid: number
  /** alpha the subnet has issued, in grains */
  alphaOut: bigint
  /** alpha in circulation: issued less burned, in grains */
  supply: bigint
  /** alpha it mints per block, in grains */
  emission: bigint
}

export type SubnetMarket = {
  /** last traded price in SILT per alpha; null: never traded */
  price: number | null
  /** the same as the chain holds it, for exact sums */
  lastPrice: Price | null
  /** change over 24 h, in percent; null: unknown */
  priceChange24h: number | null
  /** SILT traded in 24 h, in grains; null: unknown */
  volume24h: bigint | null
}

export type SubnetData = Partial<SubnetSummary> &
  Partial<SubnetMarket> & {
    netuid: number
    name: string
    symbol: string
  }
