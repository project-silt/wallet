import { amountNumber } from "@ui/silt/format"
import BigNumber from "bignumber.js"

/** Balances and holdings, as siltapp: two decimals (Lee, Dec 15, SILT-NUMBER-FORMAT.md). */
export const BALANCE_DECIMALS = 2

/**
 * Every balance on every screen, of SILT or of a subnet's token, and every total: in full with
 * fixed decimals (two unless `decimals` says otherwise), thousands separators, never rounded up;
 * from a billion up 1.23B. A tiny balance is 0.00. The exact amount is in the tooltip and in each
 * review.
 */
export const formatBalance = (
  amount: string | number | BigNumber,
  decimals: number = BALANCE_DECIMALS
) => {
  const value = new BigNumber(amount)
  if (value.isNaN()) return "—"
  // the chain counts nine decimals; more than that is a sum's rounding error
  return amountNumber(value.decimalPlaces(9, BigNumber.ROUND_DOWN).toFixed(), decimals)
}

/** Numbers that stand together share one count of decimals: with the one format, always two. */
export const sharedDecimals = (_amounts: (string | number | BigNumber)[]) => BALANCE_DECIMALS

/** Every fee: four fixed decimals, rounded up, so it never says less than it can cost. */
export const formatFee = (grains: bigint | string) =>
  new BigNumber(grains.toString())
    .shiftedBy(-9)
    .decimalPlaces(4, BigNumber.ROUND_UP)
    .toNumber()
    .toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 4 })
