import { describe, expect, it } from "vitest"
import { earningText, hotkeyEarnings, perDayFrom, siltValue } from "./hotkeyEarnings"

const G = 1_000_000_000n

/** A chain with a few storage items and a last price, for the read. */
const fakeClient = (store: Record<string, unknown>, price: unknown = null) =>
  ({
    storage: async (_p: string, item: string, params: unknown[] = []) =>
      store[`${item}(${params.join(",")})`] ?? null,
    storageOrDefault: async (_p: string, item: string, params: unknown[] = []) =>
      store[`${item}(${params.join(",")})`] ?? null,
    bestNumber: async () => 254_801,
    runtimeApi: async () => price,
  }) as never

describe("perDayFrom", () => {
  it("repeats a payout 28,800 ÷ tempo times", () => {
    expect(perDayFrom(360n * G, 1440)).toBe(7200n * G)
    expect(perDayFrom(1n * G, 100)).toBe(288n * G)
  })
  it("is nothing without a tempo", () => {
    expect(perDayFrom(5n * G, 0)).toBe(0n)
  })
})

describe("siltValue", () => {
  it("prices subnet tokens at n/d SILT, rounded down", () => {
    expect(siltValue(10n * G, { n: 1, d: 4 })).toBe(2_500_000_000n)
    expect(siltValue(1n, { n: 1, d: 3 })).toBe(0n)
  })
  it("has no value without a trade", () => {
    expect(siltValue(10n * G, null)).toBeNull()
    expect(siltValue(10n * G, { n: 1, d: 0 })).toBeNull()
  })
})

describe("earningText", () => {
  it("says what a miner earns a day", () => {
    expect(earningText({ netuid: 8, role: "miner", perDay: 12_500_000_000n })).toBe(
      "Earning about 12.5000 SN8 a day as a miner."
    )
  })
  it("says what a validator earns a day", () => {
    expect(earningText({ netuid: 3, role: "validator", perDay: 7200n * G })).toBe(
      "Earning about 7,200.0000 SN3 a day as a validator."
    )
  })
  it("says when the last payout gave nothing", () => {
    expect(earningText({ netuid: 1, role: "miner", perDay: 0n })).toBe(
      "Registered as a miner. The last payout gave it nothing."
    )
  })
})

describe("hotkeyEarnings", () => {
  it("is undefined for a hotkey without a UID", async () => {
    expect(await hotkeyEarnings(fakeClient({}), 8, "H")).toBeUndefined()
  })

  it("reads the role, shares, payout, stake and last payout of the hotkey's UID", async () => {
    // subnet 8 on the testnet, Dec 19: one payout of 360 SN8 every 1,440 blocks
    const client = fakeClient(
      {
        "Uids(8,H)": 1,
        "ValidatorPermit(8)": [true, false],
        "Incentive(8)": [0, 65_535],
        "Dividends(8)": [65_535, 0],
        "Emission(8)": ["0", "359999997120"],
        "Tempo(8)": 1440,
        "LastMechansimStepBlock(8)": "253513",
        "TotalHotkeyAlpha(H,8)": "1000000000000",
      },
      { n: 1, d: 10 }
    )
    const e = await hotkeyEarnings(client, 8, "H")
    expect(e).toEqual({
      netuid: 8,
      uid: 1,
      role: "miner",
      incentive: 1,
      dividends: 0,
      perEpoch: 359_999_997_120n,
      tempo: 1440,
      perDay: 7_199_999_942_400n,
      perDaySilt: 719_999_994_240n,
      staked: 1000n * G,
      lastPayout: 253_513,
      best: 254_801,
    })
    expect(earningText(e!)).toBe("Earning about 7,199.9999 SN8 a day as a miner.")
  })

  it("calls a permit holder a validator, and a subnet that never traded has no SILT value", async () => {
    const client = fakeClient({
      "Uids(2,V)": 0,
      "ValidatorPermit(2)": [true],
      "Dividends(2)": [32_768],
      "Emission(2)": [1_000_000_000],
      "Tempo(2)": 100,
    })
    const e = await hotkeyEarnings(client, 2, "V")
    expect(e?.role).toBe("validator")
    expect(e?.dividends).toBeCloseTo(0.5, 4)
    expect(e?.incentive).toBe(0)
    expect(e?.perDay).toBe(288n * G)
    expect(e?.perDaySilt).toBeNull()
    expect(e?.staked).toBe(0n)
    expect(e?.lastPayout).toBe(0)
  })
})
