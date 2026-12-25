/** One fill on a subnet's order book, as siltapp's indexer lists it. Amounts are in grains. */
export type SubnetTrade = {
  block: number
  /** unix timestamp in ms */
  time: number
  price: { n: number; d: number }
  alpha: string
  silt: string
  /** what the taker did */
  side: "Buy" | "Sell"
  maker: string
  taker: string
}

export type TimePeriod = "1d" | "1w" | "1m"
