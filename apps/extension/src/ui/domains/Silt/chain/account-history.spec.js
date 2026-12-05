import { describe, expect, it, vi } from "vitest"
import { indexedAccountHistory, scanAccountHistory } from "./account-history.js"

const hash = n => "0x" + n.toString(16).padStart(64, "0")
const genesis = hash(0)
const sender = "0x" + "22".repeat(32)
const receiver = "0x" + "11".repeat(32)
// Reference SCALE bytes and BLAKE2b-256 identifiers from the Siltapp indexer's
// independent Python hashlib fixture. The amount exceeds Number.MAX_SAFE_INTEGER.
const wire = "0xe0050201070000000000000002" + "11".repeat(32) + "feffffffffffffff04410442"
const id = "0x4c5d49015a0899553b17a06808f93340e0f95d1edf8184369e0db6f9fb072b6e"
const outer = "0x12c25cb3bb1bfcce509726f4c862688ec027bbe7e01a507656326165e0583717"
const amount = "18446744073709551614"
const stage = "0x9005020000" + sender.slice(2)
const u64 = n => { const bytes = Buffer.alloc(8); bytes.writeBigUInt64LE(BigInt(n)); return bytes.toString("hex") }
const signal = () => new AbortController().signal

const indexedTransfer = {
  txId: id, extrinsicHash: outer, height: 3, status: "provisional", account: sender, action: "transfer",
  success: true, feeGrains: "1000000", error: null,
  transfers: [{ from: sender, to: receiver, amountGrains: amount, asset: "SILT" }],
}

function index(tx = indexedTransfer, fields = {}) {
  return vi.fn(async () => Response.json({ genesis, account: receiver, activity: tx ? [tx] : [],
    indexedHeight: 10, asOfHeight: 9, stale: false, nextCursor: null, ...fields }))
}

function readIndex(read, cursor = null) {
  return indexedAccountHistory("https://example.com/", genesis, receiver, cursor, signal(), read)
}

function local({ height = 3, finalHeight = height, transferHeight = height, failure = false, noReceipt = false } = {}) {
  const call = vi.fn(async (method, ...args) => {
    if (method === "chain_getBlockHash") return hash(args[0])
    if (method === "chain_getBlock") {
      const h = Number(BigInt(args[0]))
      return { block: { header: { number: "0x" + h.toString(16), parentHash: hash(Math.max(0, h - 1)) },
        extrinsics: h === transferHeight ? [stage, wire] : h ? [stage] : [] } }
    }
    expect([method, ...args]).toEqual(["state_call", "SiltApi_holder_query", "0x05" + id.slice(2), hash(transferHeight)])
    if (noReceipt) return "0x0500"
    return "0x0501" + id.slice(2) + sender.slice(2) + u64(7) + u64(1000000) + u64(0) + u64(0) +
      (failure ? "010458" : "00")
  })
  return { call, at: hash(height), height, finalHeight }
}

describe("indexed Silt account history", () => {
  it("retrieves the selected recipient's transfer, exact amount and chain status on the pinned host", async () => {
    const read = index(indexedTransfer, { stale: true, nextCursor: "next" })
    const page = await readIndex(read, "prev")
    const [url, init] = read.mock.calls[0]
    expect(url.origin).toBe("https://example.com")
    expect(url.pathname).toBe("/history/v1/accounts/" + receiver)
    expect(Object.fromEntries(url.searchParams)).toEqual({ kind: "transaction", limit: "20", cursor: "prev" })
    expect(init.credentials).toBe("omit")
    expect(page).toMatchObject({ through: 9, stale: true, next: "next", rows: [
      { id, extrinsicHash: outer, status: "provisional", transfer: { from: sender, to: receiver, amountGrains: amount } },
    ] })
  })

  it("rejects wrong genesis, wrong account, orphaned or incomplete data before displaying a result", async () => {
    await expect(readIndex(index(null, { genesis: hash(5) }))).rejects.toThrow("different network")
    await expect(readIndex(index(null, { account: sender }))).rejects.toThrow("different network or account")
    await expect(readIndex(index({ ...indexedTransfer, status: "orphaned" }))).rejects.toThrow("history record")
    await expect(readIndex(index(null, { indexedHeight: null }))).rejects.toThrow("Incomplete")
  })

  it("never credits a failed or unrelated transfer to the receiver", async () => {
    expect((await readIndex(index({ ...indexedTransfer, success: false }))).rows).toEqual([])
    const elsewhere = { from: sender, to: hash(4), amountGrains: "123", asset: "SILT" }
    expect((await readIndex(index({ ...indexedTransfer, transfers: [elsewhere] }))).rows).toEqual([])
  })

  it("bounds index response memory even if a server omits Content-Length", async () => {
    await expect(readIndex(async () => new Response(" ".repeat(256 * 1024 + 1)))).rejects.toThrow("wallet limit")
  })

  it("reports a reorganized page anchor so the wallet can offer to reload", async () => {
    await expect(readIndex(async () => ({ status: 409 }), "old")).rejects.toThrow("chain changed")
  })
})

describe("account history from a private Silt node", () => {
  it("recovers a pre-existing transfer for sender and recipient without wallet storage", async () => {
    const snap = local({ finalHeight: 0 })
    const cache = new Map()
    for (const account of [receiver, sender]) {
      const { rows } = await scanAccountHistory(snap, account, null, signal(), cache)
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ id, extrinsicHash: outer, fee: "1000000", status: "provisional",
        transfer: { from: sender, to: receiver, amountGrains: amount, asset: "SILT" } })
    }
    expect((await scanAccountHistory(snap, hash(4), null, signal(), cache)).rows).toEqual([])
    const calls = snap.call.mock.calls.length
    const finalized = await scanAccountHistory({ ...snap, finalHeight: 3 }, receiver, null, signal(), cache)
    expect(finalized.rows[0].status).toBe("finalized")
    expect(snap.call.mock.calls).toHaveLength(calls)
  })

  it("never credits failed, unrelated or absent receipts", async () => {
    const failed = local({ failure: true })
    expect((await scanAccountHistory(failed, receiver, null, signal(), new Map())).rows).toEqual([])
    const { rows } = await scanAccountHistory(failed, sender, null, signal(), new Map())
    expect(rows[0]).toMatchObject({ id, failed: true, error: "X", fee: "1000000", transfer: null })
    await expect(scanAccountHistory(local({ noReceipt: true }), receiver, null, signal(), new Map())).rejects.toThrow("receipt is missing")
  })

  it("scans a bounded page and can recover an older transfer with a checked cursor", async () => {
    const snap = local({ height: 39, transferHeight: 6 })
    const cache = new Map()
    const page = await scanAccountHistory(snap, receiver, null, signal(), cache)
    expect(page).toMatchObject({ rows: [], from: 8, through: 39, next: { height: 7, hash: hash(7) } })
    expect(snap.call.mock.calls.filter(([m]) => m === "chain_getBlock")).toHaveLength(32)
    const older = await scanAccountHistory(snap, receiver, page.next, signal(), cache)
    expect(older.rows[0].id).toBe(id)
    expect(older.next).toBe(null)
    await expect(scanAccountHistory(snap, receiver, { height: 7, hash: hash(55) }, signal(), cache)).rejects.toThrow("chain changed")
  })

  it("stops reading the node after leaving the page", async () => {
    const snap = local()
    await expect(scanAccountHistory(snap, receiver, null, AbortSignal.abort(), new Map())).rejects.toThrow()
    expect(snap.call).not.toHaveBeenCalled()
  })
})
