import type { WalletTransaction } from "@core/domains/transactions/types"
import { subDTaoTokenId, subNativeTokenId } from "@talismn/chaindata-provider"
import { describe, expect, it } from "vitest"
import {
  activityTitle,
  type IndexedActivity,
  indexedTransactions,
  listTitle,
  mergeActivity,
  tokenIdOfAsset,
} from "./activity"
// Recorded from https://testnet.siltapp.io/market/v1/activity/<a public test account>
import recorded from "./fixtures/indexer-activity.json"

const ACCOUNT = "5H2jfM6FRDHtmeg9k8mpztp66AFTwhuGrArKdQPEe2o3Vxy6"
const NET = "testnet"
const SILT = subNativeTokenId(NET)
const rows = recorded as IndexedActivity[]
const hashOf = (n: number) => `0x${String(n).padStart(64, "0")}` as `0x${string}`

const row = (over: Partial<IndexedActivity>): IndexedActivity => ({
  hash: hashOf(1),
  block: 10,
  time: 1_000_000,
  kind: "Transfer",
  summary: "ignored",
  fee: "100",
  failed: false,
  partial: null,
  change: [{ asset: "SILT", amount: "-5" }],
  ...over,
})

const local = (over: Partial<WalletTransaction>): WalletTransaction => ({
  id: hashOf(1),
  platform: "polkadot",
  networkId: NET,
  account: ACCOUNT,
  hash: hashOf(1),
  status: "pending",
  confirmed: false,
  label: "Send 5 SILT to 5Dxyz",
  timestamp: 999_000,
  ...over,
})

describe("indexer rows as Activity entries", () => {
  const txs = indexedTransactions(ACCOUNT, NET, rows)

  it("keeps every recorded row, newest first, all confirmed", () => {
    expect(txs).toHaveLength(rows.length)
    expect(txs.map((t) => t.timestamp)).toEqual(rows.map((r) => r.time))
    expect(txs.every((t) => t.status === "success" && t.confirmed && t.indexed)).toBe(true)
  })

  it("names entries from the kind, never from the summary", () => {
    expect(txs.map((t) => t.label)).toEqual([
      "Received",
      "Sent subnet tokens",
      "Received",
      "Sent subnet tokens",
      "Sent",
      "Received",
      "Sent",
      "Swap",
    ])
    for (const t of txs) expect(t.label).not.toMatch(/5[A-Za-z0-9]{4}…/)
  })

  it("shows what changed as tokens of this network", () => {
    expect(txs[0].txInfo).toEqual({
      type: "silt-change",
      changes: [{ tokenId: SILT, amount: "1593820256" }],
    })
    expect(txs[2].txInfo).toEqual({
      type: "silt-change",
      changes: [{ tokenId: subDTaoTokenId(NET, 8), amount: "60000000" }],
    })
    expect(txs[7].txInfo).toEqual({
      type: "silt-change",
      changes: [
        { tokenId: SILT, amount: "-400000000" },
        { tokenId: subDTaoTokenId(NET, 8), amount: "15348016268" },
      ],
    })
    expect(txs[1].txInfo).toBeUndefined() // the indexer records no change for it
  })

  it("gives a fee only to what the account signed", () => {
    expect(txs[0].fee).toBeUndefined()
    expect(txs[4].fee).toBe("332353")
  })

  it("uses the hash as the id of a signed transaction, and its own id otherwise", () => {
    expect(txs[4].id).toBe(rows[4].hash)
    expect(txs[0].id).toBe(`${rows[0].hash}:Received:0`)
    const fills = indexedTransactions(ACCOUNT, NET, [
      row({ kind: "Sell order filled", fee: null }),
      row({ kind: "Sell order filled", fee: null }),
    ])
    expect(new Set(fills.map((t) => t.id)).size).toBe(2)
  })

  it("keeps a failed transaction visible, with its fee and no amounts", () => {
    const [tx] = indexedTransactions(ACCOUNT, NET, [row({ failed: true, change: null })])
    expect(tx.status).toBe("error")
    expect(tx.error).toBe("It failed on the chain. Only the fee was paid.")
    expect(tx.fee).toBe("100")
    expect(tx.txInfo).toBeUndefined()
  })

  it("says when some steps of a batch failed", () => {
    const [tx] = indexedTransactions(ACCOUNT, NET, [
      row({ kind: "Batch", partial: { failed: 1, total: 3 } }),
    ])
    expect(tx.status).toBe("success")
    expect(tx.error).toBe("1 of 3 steps failed. The others went through.")
  })

  it("adds up the staking rewards paid on one day", () => {
    const day = new Date(2026, 11, 14, 12).getTime()
    const reward = (n: number, time: number, amount: string) =>
      row({
        hash: hashOf(n),
        kind: "Staking reward",
        fee: null,
        time,
        change: [{ asset: "SILT", amount }],
      })
    const txs = indexedTransactions(ACCOUNT, NET, [
      reward(3, day + 3_000, "30"),
      reward(2, day + 2_000, "20"),
      row({ hash: hashOf(9), time: day + 1_500 }),
      reward(1, day + 1_000, "10"),
      reward(0, day - 86_400_000, "7"),
    ])
    expect(txs.map((t) => t.label)).toEqual(["Staking reward", "Sent", "Staking reward"])
    expect(txs[0]).toMatchObject({
      timestamp: day + 3_000,
      hash: hashOf(3),
      note: "3 payouts added up",
      txInfo: { type: "silt-change", changes: [{ tokenId: SILT, amount: "60" }] },
    })
    expect(txs[2].note).toBeUndefined()
    expect(txs[2].txInfo).toEqual({
      type: "silt-change",
      changes: [{ tokenId: SILT, amount: "7" }],
    })
  })

  it("skips assets and amounts it can't read", () => {
    const [tx] = indexedTransactions(ACCOUNT, NET, [
      row({
        change: [
          { asset: "DOT", amount: "1" },
          { asset: "SILT", amount: "lots" },
          { asset: "SN3", amount: "-2" },
        ],
      }),
    ])
    expect(tx.txInfo).toEqual({
      type: "silt-change",
      changes: [{ tokenId: subDTaoTokenId(NET, 3), amount: "-2" }],
    })
  })
})

describe("titles and tokens", () => {
  it("names a call the wallet has no word for from the call itself", () => {
    expect(activityTitle("Proxy.add_proxy")).toBe("Add proxy")
    expect(activityTitle("Staking reward")).toBe("Staking reward")
    expect(activityTitle("Something")).toBe("Something")
  })
  it("reads SILT and subnet tokens", () => {
    expect(tokenIdOfAsset(NET, "SILT")).toBe(SILT)
    expect(tokenIdOfAsset(NET, "SN12")).toBe(subDTaoTokenId(NET, 12))
    expect(tokenIdOfAsset(NET, "X")).toBeNull()
  })
})

describe("merging the wallet's own log with the indexer", () => {
  it("shows a pending send at once, before the indexer has it", () => {
    const pending = local({})
    expect(mergeActivity([pending], [])).toEqual([pending])
  })

  it("replaces a sent transaction with the indexed entry once it lands", () => {
    const sent = local({
      status: "success",
      confirmed: true,
      siteUrl: "https://siltapp.io",
      txInfo: { type: "transfer", tokenId: SILT, value: "5", to: "5Dxyz" },
    })
    const indexed = indexedTransactions(ACCOUNT, NET, [row({ time: 1_000_500 })])
    const merged = mergeActivity([sent], indexed)
    expect(merged).toHaveLength(1)
    expect(merged[0]).toMatchObject({
      id: hashOf(1),
      status: "success",
      indexed: true,
      timestamp: 1_000_500,
      fee: "100",
      blockNumber: "10",
      // the wallet's own title, site and recipient stay
      label: "Send 5 SILT to 5Dxyz",
      siteUrl: "https://siltapp.io",
      txInfo: { type: "silt-change", changes: [{ tokenId: SILT, amount: "-5" }], to: "5Dxyz" },
    })
  })

  it("keeps the wallet's own reason when the chain says it failed", () => {
    const failed = local({ status: "error", confirmed: true, error: "Not enough SILT." })
    const indexed = indexedTransactions(ACCOUNT, NET, [row({ failed: true, change: null })])
    const [tx] = mergeActivity([failed], indexed)
    expect(tx).toMatchObject({ status: "error", error: "Not enough SILT.", indexed: true })
  })

  it("keeps failed and expired sends the indexer never saw", () => {
    const expired = local({ id: hashOf(7), hash: hashOf(7), status: "error", timestamp: 5 })
    const indexed = indexedTransactions(ACCOUNT, NET, [row({ kind: "Received", fee: null })])
    const merged = mergeActivity([expired], indexed)
    expect(merged.map((t) => t.id)).toEqual([`${hashOf(1)}:Received:0`, hashOf(7)])
  })

  it("doesn't merge a received entry with a send of the same hash", () => {
    // someone else's transaction that paid this account can't be this wallet's send
    const indexed = indexedTransactions(ACCOUNT, NET, [row({ kind: "Received", fee: null })])
    expect(mergeActivity([local({})], indexed)).toHaveLength(2)
  })

  it("keeps another account's and another network's entries apart", () => {
    const other = local({ account: "5Other" })
    const testnet = indexedTransactions(ACCOUNT, NET, [row({})])
    expect(mergeActivity([other], testnet)).toHaveLength(2)
    expect(mergeActivity([local({ networkId: "mainnet" })], testnet)).toHaveLength(2)
  })

  it("lists everything newest first", () => {
    const merged = mergeActivity(
      [local({ id: hashOf(5), hash: hashOf(5), timestamp: 2_000_000 })],
      indexedTransactions(ACCOUNT, NET, rows)
    )
    const times = merged.map((t) => t.timestamp)
    expect(times).toEqual([...times].sort((a, b) => b - a))
    expect(merged[0].id).toBe(`${rows[0].hash}:Received:0`)
    expect(merged.at(-1)?.id).toBe(hashOf(5))
  })
})

describe("the other side of a transfer, from the indexer's from and to", () => {
  const OTHER = "5DL29mKbGSx6DkyXGo4x7FuKZspTpypdUBvgdZpHu73LmWgB"
  const info = (tx: WalletTransaction | undefined) =>
    tx?.txInfo?.type === "silt-change" ? tx.txInfo : undefined

  it("a received transfer names its sender, never the account itself", () => {
    const [tx] = indexedTransactions(ACCOUNT, NET, [
      row({ kind: "Received", from: OTHER, to: ACCOUNT, change: [{ asset: "SILT", amount: "5" }] }),
    ])
    expect(info(tx)?.from).toBe(OTHER)
    expect(info(tx)?.to).toBeUndefined()
  })

  it("a send names its recipient", () => {
    const [tx] = indexedTransactions(ACCOUNT, NET, [
      row({
        kind: "Transfer",
        from: ACCOUNT,
        to: OTHER,
        change: [{ asset: "SILT", amount: "-5" }],
      }),
    ])
    expect(info(tx)?.to).toBe(OTHER)
    expect(info(tx)?.from).toBeUndefined()
  })

  it("null, missing or malformed: no side is shown", () => {
    for (const sides of [{ from: null, to: null }, {}, { from: "5abc", to: "silt_x" }]) {
      const [tx] = indexedTransactions(ACCOUNT, NET, [
        row({ kind: "Received", ...sides, change: [{ asset: "SILT", amount: "5" }] }),
      ])
      expect(info(tx)?.from).toBeUndefined()
      expect(info(tx)?.to).toBeUndefined()
    }
  })
})

it("an Activity row's title leaves the amount to the right-hand column (Lee, 4.4)", () => {
  expect(listTitle("Send 0.5 SILT to silt_AgWK")).toBe("Send SILT to silt_AgWK")
  expect(listTitle("Send 1,234.5678 SN8 to 5Dxyz")).toBe("Send SN8 to 5Dxyz")
  expect(listTitle("Send all your SILT to 5Dxyz")).toBe("Send all your SILT to 5Dxyz")
  expect(listTitle("Stake 0.01 SN2 to validator 5Dabc")).toBe("Stake SN2 to validator 5Dabc")
  expect(listTitle("Unstake < 0.0001 SILT")).toBe("Unstake SILT")
  expect(listTitle("Add 3 SILT to your stake")).toBe("Add SILT to your stake")
  expect(listTitle("Buy 2 ORCA (SN2) at 2.1 SILT each, max 4.2 SILT")).toBe("Buy ORCA (SN2)")
  expect(listTitle("Sell 2 ORCA (SN2) at 2.1 SILT each or better")).toBe("Sell ORCA (SN2)")
  expect(listTitle("Stake 1 SILT, then stake behind 2 validators")).toBe(
    "Stake SILT, then stake behind 2 validators"
  )
  expect(listTitle("Pay out 3 staking rewards")).toBe("Pay out 3 staking rewards")
  expect(listTitle("Cancel order #12")).toBe("Cancel order #12")
  expect(listTitle("Received")).toBe("Received")
})
