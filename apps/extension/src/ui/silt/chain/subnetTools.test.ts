import { describe, expect, it } from "vitest"
import {
  activityCutoffBlocks,
  blocksAgoText,
  emissionSplit,
  hotkeyInfo,
  neuronWeights,
  percentText,
  perU16,
  WEIGHT_ONE,
  weightsState,
} from "./subnetTools"

describe("emissionSplit", () => {
  it("reads the testnet's default split: 18% owner, 41% validators, 41% miners", () => {
    // subnet 1 on the testnet, as the chain stores it
    const s = emissionSplit([
      0,
      0,
      "3320329489486196244",
      "7563207292111677685",
      "7563207292111677686",
    ])
    expect(percentText(s.owner)).toBe("18.00%")
    expect(percentText(s.validators)).toBe("41.00%")
    expect(percentText(s.miners)).toBe("41.00%")
    expect(s.burned + s.recycled + s.other).toBe(0)
  })

  it("reads a split with no owner cut", () => {
    const s = emissionSplit([0, 0, 0, "7378697629483820646", "11068046444225730969"])
    expect(s.owner).toBe(0)
    expect(percentText(s.validators)).toBe("40.00%")
    expect(percentText(s.miners)).toBe("60.00%")
  })

  it("names burned and recycled alpha", () => {
    const fifth = WEIGHT_ONE / 5n
    const s = emissionSplit([fifth, fifth, fifth, fifth, WEIGHT_ONE - 4n * fifth])
    expect(percentText(s.burned)).toBe("20.00%")
    expect(percentText(s.recycled)).toBe("20.00%")
    expect(s.other).toBe(0)
  })

  it("reports what the vector leaves unassigned as other", () => {
    const half = WEIGHT_ONE / 2n
    const s = emissionSplit([0, 0, 0, half / 2n, half / 2n])
    expect(percentText(s.other)).toBe("50.00%")
  })

  it("refuses anything but five whole numbers in range", () => {
    expect(() => emissionSplit(undefined)).toThrow()
    expect(() => emissionSplit([1, 2, 3])).toThrow()
    expect(() => emissionSplit([0, 0, 0, 0, "x"])).toThrow()
    expect(() => emissionSplit([0, 0, 0, 0, (WEIGHT_ONE + 1n).toString()])).toThrow()
    expect(() => emissionSplit([0, 0, 0, 0, -1])).toThrow()
  })
})

describe("perU16 and percentText", () => {
  it("shows the testnet's maximum take as 18%", () => {
    expect(percentText(perU16(11796))).toBe("18.00%")
  })
  it("rounds small and large shares sensibly", () => {
    expect(percentText(0)).toBe("0.00%")
    expect(percentText(0.00001)).toBe("0.001%")
    expect(percentText(0.0025)).toBe("0.25%")
    expect(percentText(0.415)).toBe("41.50%")
    expect(percentText(1)).toBe("100.00%")
    expect(percentText(Number.NaN)).toBe("0.00%")
  })
  it("refuses a value that isn't a number", () => {
    expect(() => perU16("abc")).toThrow()
  })
})

describe("activityCutoffBlocks", () => {
  it("is factor × tempo / 1000, at least one block", () => {
    expect(activityCutoffBlocks(13_889, 1440)).toBe(20_000)
    expect(activityCutoffBlocks(13_889, 100)).toBe(1388)
    expect(activityCutoffBlocks(0, 1440)).toBe(1)
  })
})

describe("weightsState", () => {
  it("never set", () => {
    expect(weightsState(undefined, 100, 50)).toEqual({ state: "none", ago: undefined })
    expect(weightsState(0, 100, 50).state).toBe("none")
  })
  it("active within the cutoff, stale after it", () => {
    expect(weightsState(60, 100, 50)).toEqual({ state: "active", ago: 40 })
    expect(weightsState(50, 100, 50)).toEqual({ state: "active", ago: 50 })
    expect(weightsState(49, 100, 50)).toEqual({ state: "stale", ago: 51 })
  })
  it("never counts a block from the future as negative", () => {
    expect(weightsState(120, 100, 50)).toEqual({ state: "active", ago: 0 })
  })
})

describe("blocksAgoText", () => {
  it("says how long ago at three seconds a block", () => {
    expect(blocksAgoText(1)).toBe("1 block ago (about 3 seconds)")
    expect(blocksAgoText(100)).toBe("100 blocks ago (about 5 minutes)")
    expect(blocksAgoText(2400)).toBe("2,400 blocks ago (about 2 hours)")
    expect(blocksAgoText(82_000)).toBe("82,000 blocks ago (about 3 days)")
  })
})

/** A chain with a few storage items, for the reads. */
const fakeClient = (store: Record<string, unknown>, maps: Record<string, [unknown, unknown][]>) =>
  ({
    storage: async (_p: string, item: string, params: unknown[] = []) =>
      store[`${item}(${params.join(",")})`] ?? null,
    storageOrDefault: async (_p: string, item: string, params: unknown[] = []) =>
      store[`${item}(${params.join(",")})`] ?? null,
    storageMap: async (_p: string, item: string, params: unknown[] = []) =>
      maps[`${item}(${params.join(",")})`] ?? [],
    bestNumber: async () => 1000,
  }) as never

describe("hotkeyInfo", () => {
  it("lists the subnets a hotkey has a UID on, and its take", async () => {
    const client = fakeClient(
      { "Delegates(H)": 11796, "Uids(2,H)": 0, "Uids(5,H)": 3 },
      {
        "IsNetworkMember(H)": [
          [5, true],
          [2, true],
          [[7], false],
        ],
      }
    )
    expect(await hotkeyInfo(client, "H")).toEqual({
      hotkey: "H",
      take: 11796 / 65535,
      subnets: [
        { netuid: 2, uid: 0 },
        { netuid: 5, uid: 3 },
      ],
    })
  })
})

describe("neuronWeights", () => {
  it("is undefined for a hotkey without a UID", async () => {
    expect(await neuronWeights(fakeClient({}, {}), 2, "H")).toBeUndefined()
  })

  it("reads the permit, last update, row and commits of the hotkey's UID", async () => {
    const client = fakeClient(
      {
        "Uids(2,H)": 1,
        "ValidatorPermit(2)": [false, true],
        "LastUpdate(2)": [0, 900],
        "Weights(2,1)": [
          [0, 10],
          [3, 20],
        ],
        "CommitRevealWeightsEnabled(2)": true,
        "RevealPeriodEpochs(2)": 1,
        "Tempo(2)": 100,
        "ActivityCutoffFactorMilli(2)": 2000,
        "WeightCommits(2,H)": [["0xab", 1, 2, 3]],
      },
      {
        "TimelockedWeightCommits(2)": [
          [
            4,
            [
              ["H", 1, "0x", 9],
              ["J", 1, "0x", 9],
            ],
          ],
          [5, [["H", 2, "0x", 9]]],
        ],
      }
    )
    expect(await neuronWeights(client, 2, "H")).toEqual({
      netuid: 2,
      uid: 1,
      permit: true,
      lastUpdate: 900,
      weights: 2,
      best: 1000,
      cutoff: 200,
      commitReveal: true,
      revealPeriod: 1,
      pendingCommits: 1,
      timelockedCommits: 2,
    })
  })
})
