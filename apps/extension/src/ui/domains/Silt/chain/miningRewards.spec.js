import { describe, expect, it, vi } from "vitest"

import { accounts } from "./network.js"

const account = "ab".repeat(32)
const other = "cd".repeat(32)
const prefix = "0x0934b225d29c10c315cd2a2b1fea992be89521675525f9f1dc8027175510bed4"
const block = "0x" + "11".repeat(32)
const subsidy = 250_000_000n

function u32(n) {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32LE(n)
  return bytes.toString("hex")
}

function u64(n) {
  const bytes = Buffer.alloc(8)
  bytes.writeBigUInt64LE(n)
  return bytes.toString("hex")
}

// The map sorts by the hash before the encoded unlock height. Choose the
// ordering explicitly so the earliest personal payout appears on the last page.
function reward(rank, unlock, owner = other, grains = subsidy) {
  return [prefix + rank.toString(16).padStart(16, "0") + u32(unlock), "0x" + owner + u64(grains)]
}

function snapshot(height, maturity, entries, terminal = null) {
  const rows = new Map(entries)
  const call = vi.fn((method, ...args) => {
    expect(args.at(-1)).toBe(block)
    switch (method) {
      case "state_call":
        expect(args.slice(0, 2)).toEqual(["SiltApi_holder_query", "0x01" + account])
        // Tag 1 and a default account with empty nominations and unlocks.
        return "0x01" + "00".repeat(24 + 1 + 1 + 32 + 1 + 8 + 1)
      case "state_getStorage":
        return "0x" + "00".repeat(26) + u64(1n) + u32(maturity)
      case "state_getKeysPaged": {
        const [requestedPrefix, limit, cursor] = args
        expect(requestedPrefix).toBe(prefix)
        return [...rows.keys()].sort().filter((key) => cursor === null || key > cursor).slice(0, limit)
      }
      case "state_queryStorageAt":
        return [{ block, changes: args[0].map((key) => [key, rows.get(key)]).reverse() }]
      default:
        throw new Error("Unexpected RPC method " + method)
    }
  })
  return { height, terminal, at: block, call }
}

describe("pending mining rewards", () => {
  it("totals this account across multiple pages and preserves the exact subsidy and fees", async () => {
    const entries = Array.from({ length: 200 }, (_, rank) => reward(rank, 400 - rank))
    const large = 9_007_199_254_740_993n
    entries[0] = reward(0, 400, account, large)
    entries[190] = reward(190, 210, account, subsidy + 7n)
    const view = snapshot(200, 200, entries)
    expect(await accounts(view, account)).toMatchObject({
      immature: large + subsidy + 7n,
      nextMiningReward: { height: 210, amount: subsidy + 7n },
      complete: true,
    })
    expect(view.call.mock.calls.filter(([method]) => method === "state_queryStorageAt")).toHaveLength(2)
  })

  it("keeps paying outstanding PoW rewards during NPoS and stops reading the queue after maturity", async () => {
    const last = reward(0, 140, account, subsidy)
    expect(await accounts(snapshot(139, 100, [last], 40), account)).toMatchObject({
      immature: subsidy,
      nextMiningReward: { height: 140, amount: subsidy },
    })
    const after = snapshot(140, 100, [], 40)
    expect(await accounts(after, account)).toMatchObject({ immature: 0n, nextMiningReward: null })
    expect(after.call.mock.calls.map(([method]) => method)).not.toContain("state_getKeysPaged")
  })

  it.each([
    ["wrong block", (set) => { set.block = "0x" + "22".repeat(32) }],
    ["missing payout", (set) => { set.changes.pop() }],
    ["duplicate payout", (set) => { set.changes[1] = set.changes[0] }],
    ["truncated payout", (set) => { set.changes[0][1] = "0xab" }],
  ])("rejects a %s instead of displaying a partial balance", async (_, corrupt) => {
    const view = snapshot(100, 100, [reward(0, 101, account), reward(1, 102, account)])
    const call = view.call
    view.call = (method, ...args) => {
      const result = call(method, ...args)
      if (method === "state_queryStorageAt") corrupt(result[0])
      return result
    }
    await expect(accounts(view, account)).rejects.toThrow(/Incomplete|Unexpected|truncated/)
  })
})
