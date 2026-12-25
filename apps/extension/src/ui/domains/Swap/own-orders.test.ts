import type { Offer } from "@ui/silt/chain/reads"
import type { TFunction } from "i18next"
import { describe, expect, it } from "vitest"
import { describeOwnOrders } from "./own-orders"

const t = ((text: string, values: Record<string, unknown> = {}) =>
  text.replace(/{{(\w+)}}/g, (_, k) => String(values[k]))) as unknown as TFunction
const offer = (id: bigint, n: number, side: "Buy" | "Sell" = "Sell"): Offer => ({
  id,
  netuid: 2,
  side,
  amount: 1_500_000_000n,
  price: { n, d: 100 },
  stakeTo: null,
})

describe("describeOwnOrders", () => {
  it("says nothing without orders", () => {
    expect(describeOwnOrders([], "SN2", t)).toBeUndefined()
  })

  it("names a single order in full", () => {
    const { text, list } = describeOwnOrders([offer(7n, 210)], "SN2", t)!
    expect(text).toContain("your sell order #7 (1.5 SN2 at 1 SN2 = 2.1 SILT)")
    expect(list).toHaveLength(1)
  })

  it("puts many in one text, with the price range and every order in the list", () => {
    const { text, list } = describeOwnOrders(
      [offer(7n, 210), offer(8n, 190), offer(9n, 200)],
      "SN2",
      t
    )!
    expect(text).toContain("3 of your sell orders (1 SN2 = 1.9 to 2.1 SILT)")
    expect(list).toEqual([
      "#7: 1.5 SN2 at 1 SN2 = 2.1 SILT",
      "#8: 1.5 SN2 at 1 SN2 = 1.9 SILT",
      "#9: 1.5 SN2 at 1 SN2 = 2 SILT",
    ])
  })

  it("gives a buy order's amount in SILT", () => {
    const { text, list } = describeOwnOrders(
      [offer(7n, 210, "Buy"), offer(8n, 190, "Buy")],
      "SN2",
      t
    )!
    expect(text).toContain("2 of your buy orders")
    expect(list[0]).toBe("#7: 1.5 SILT at 1 SN2 = 2.1 SILT")
  })
})
