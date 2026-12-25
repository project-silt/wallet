import type { SiltClient } from "@ui/silt/chain/client"
import { beforeEach, describe, expect, it, vi } from "vitest"

const positions = vi.hoisted(() => vi.fn())
vi.mock("@ui/silt/chain/reads", () => ({ alphaPositions: positions }))

import { leftoverText, minimumNomination, readLeftoverStake, smallLeftover } from "./leftoverStake"

const ONE = 1_000_000_000n
const unstaking = { address: "me", hotkey: "validator", netuid: 2, amount: ONE }

/** a chain with a minimum stake of 0.002 and the given factor */
const chain = (factor: unknown, owner: unknown = "someone") =>
  ({
    storageOrDefault: async () => factor,
    constant: async () => 2_000_000,
    storage: async () => {
      if (owner instanceof Error) throw owner
      return owner
    },
  }) as unknown as SiltClient

const stake = (amount: bigint, hotkey = "validator", netuid = 2) =>
  positions.mockResolvedValue([{ netuid, free: 0n, staked: [{ hotkey, amount }] }])

beforeEach(() => {
  stake(ONE + 100_000_000n)
})

describe("smallLeftover", () => {
  it("is what is left when it is more than 0 and less than the minimum", () => {
    expect(smallLeftover(10n, 9n, 2n)).toEqual({ leftover: 1n, minimum: 2n })
    expect(smallLeftover(10n, 8n, 2n)).toBeUndefined()
    expect(smallLeftover(10n, 10n, 2n)).toBeUndefined()
    expect(smallLeftover(10n, 11n, 2n)).toBeUndefined()
    expect(smallLeftover(10n, 9n, 0n)).toBeUndefined()
  })
})

describe("readLeftoverStake", () => {
  it("counts the minimum as the chain does: millionths of the minimum stake, rounded down", () => {
    expect(minimumNomination(2_000_000n, 100_000_000n)).toBe(200_000_000n)
    expect(minimumNomination(3n, 1_500_000n)).toBe(4n)
  })

  it("finds a leftover below the minimum", async () => {
    expect(await readLeftoverStake(chain(100_000_000), unstaking)).toEqual({
      leftover: 100_000_000n,
      minimum: 200_000_000n,
    })
  })

  it("finds nothing when the leftover is the minimum or more", async () => {
    stake(ONE + 200_000_000n)
    expect(await readLeftoverStake(chain(100_000_000), unstaking)).toBeUndefined()
  })

  it("finds nothing when all of it is unstaked, or there is no minimum", async () => {
    expect(await readLeftoverStake(chain(0), unstaking)).toBeUndefined()
    stake(ONE)
    expect(await readLeftoverStake(chain(100_000_000), unstaking)).toBeUndefined()
  })

  it("finds nothing for the account's own hotkey", async () => {
    expect(await readLeftoverStake(chain(100_000_000, "me"), unstaking)).toBeUndefined()
  })

  it("throws when the minimum, the owner or the stake can't be read", async () => {
    for (const unreadable of [null, undefined, "", "unreadable", {}])
      await expect(readLeftoverStake(chain(unreadable), unstaking)).rejects.toThrow("read a number")
    const down = chain(100_000_000, new Error("down"))
    await expect(readLeftoverStake(down, unstaking)).rejects.toThrow("down")
    stake(ONE, "another")
    await expect(readLeftoverStake(chain(100_000_000), unstaking)).rejects.toThrow("stake")
    positions.mockRejectedValue(new Error("down"))
    await expect(readLeftoverStake(chain(100_000_000), unstaking)).rejects.toThrow("down")
  })
})

it("says what is left, the minimum and where it goes", () => {
  expect(leftoverText({ leftover: 100_000_000n, minimum: 200_000_000n }, "SN2")).toBe(
    "This leaves 0.1 SN2, below the network's minimum of 0.2 SN2. The chain will move that 0.1 SN2 to your unstaked balance, where it earns nothing."
  )
})
