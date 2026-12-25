// The Staking form's "Return now" against siltapp's own vector file (W4, siltapp a6d52d7,
// portal/lib/return-now-vectors.json), copied here unchanged, so the wallet and siltapp can't
// disagree. SILTAPP_VECTORS=<path> runs it against a newer copy.
import { readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"
import {
  amountReturn,
  averageCommission,
  chosenCommission,
  formatDaily,
  formatDailyPct,
  isHighDaily,
  type NetworkValidator,
  perDayLine,
  yearlyRate,
} from "./stakeReturn"

type Case = {
  name: string
  rewardPerDay: string
  totalStaked: string
  validators: { stash: string; commission: number; backing: string; active: boolean }[]
  amount: string | null
  picks: string[]
  expect: {
    networkDaily: string
    networkHighTip: boolean
    amountPerDay: string | null
    amountDaily: string | null
    amountHighTip: boolean | null
  }
}
const file =
  process.env.SILTAPP_VECTORS ??
  new URL("./fixtures/siltapp-return-now-vectors.json", import.meta.url).pathname
const { cases } = JSON.parse(readFileSync(file, "utf8")) as { cases: Case[] }

describe("siltapp's Return now vectors", () => {
  test("the file has cases", () => expect(cases.length).toBeGreaterThanOrEqual(9))
  for (const c of cases)
    test(c.name, () => {
      const vs: NetworkValidator[] = c.validators.map((v) => ({ ...v, backing: BigInt(v.backing) }))
      const daily = BigInt(c.rewardPerDay)
      const staked = BigInt(c.totalStaked)
      const network = yearlyRate(daily, staked, averageCommission(vs))
      expect(formatDaily(network)).toBe(c.expect.networkDaily)
      expect(isHighDaily(network)).toBe(c.expect.networkHighTip)
      const r = c.amount
        ? amountReturn(daily, staked, BigInt(c.amount), chosenCommission(vs, c.picks))
        : null
      expect(r ? perDayLine(r.perDay) : null).toBe(c.expect.amountPerDay)
      expect(r ? formatDailyPct(r.pct) : null).toBe(c.expect.amountDaily)
      expect(r ? isHighDaily(r.yearly) : null).toBe(c.expect.amountHighTip)
    })
})
