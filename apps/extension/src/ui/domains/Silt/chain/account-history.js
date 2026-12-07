import { blake2AsU8a } from "@polkadot/util-crypto"
import { query, Reader, readJsonResponse, rpc, toHex } from "./network.js"

const HASH = /^0x[0-9a-f]{64}$/
const GRAINS = /^(?:0|[1-9][0-9]{0,19})$/
const PAGE_SIZE = 20
const BLOCK_WINDOW = 32
const isHeight = n => Number.isSafeInteger(n) && n >= 0

export class HistoryChainChanged extends Error {
  constructor() { super("The chain changed. Refresh to return to the latest transactions.") }
}

function requireData(ok, message) {
  if (!ok) throw new Error(message)
}

function accountRow(tx, account) {
  requireData(HASH.test(tx.txId) && HASH.test(tx.extrinsicHash) && HASH.test(tx.account) && isHeight(tx.height) &&
    ["finalized", "provisional"].includes(tx.status) && typeof tx.success === "boolean" &&
    typeof tx.action === "string" && typeof tx.feeGrains === "string" && GRAINS.test(tx.feeGrains) &&
    (tx.error == null || typeof tx.error === "string") && Array.isArray(tx.transfers),
  "Unrecognized transaction history record.")
  const transfer = tx.success && tx.transfers.find(t => t.to === account || t.from === account)
  if (!transfer && tx.account !== account) return null
  if (transfer) {
    requireData(transfer.from === tx.account && HASH.test(transfer.to) &&
      typeof transfer.amountGrains === "string" && GRAINS.test(transfer.amountGrains) &&
      /^[A-Z][A-Z0-9]{1,11}$/.test(transfer.asset), "Invalid transfer in account history.")
  }
  return {
    id: tx.txId, extrinsicHash: tx.extrinsicHash, height: tx.height, status: tx.status, fee: tx.feeGrains,
    failed: !tx.success, error: tx.error, action: tx.action, transfer: transfer || null,
  }
}

async function readPinnedHistory(url, {signal}) {
  signal.throwIfAborted()
  const account = url.pathname.split("/").pop()
  const result = await rpc(url.origin + "/", "silt_walletAccountHistory", account, url.searchParams.get("cursor"))
  signal.throwIfAborted()
  return new Response(JSON.stringify(result.page), {status: result.status})
}

export async function indexedAccountHistory(endpoint, genesis, account, cursor, signal, read = readPinnedHistory) {
  const url = new URL("/history/v1/accounts/" + account, endpoint)
  url.searchParams.set("kind", "transaction")
  url.searchParams.set("limit", String(PAGE_SIZE))
  if (cursor) url.searchParams.set("cursor", cursor)
  const response = await read(url, {
    credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  })
  if (response.status === 409) throw new HistoryChainChanged()
  requireData(response.ok, "The transaction index is unavailable.")
  const data = await readJsonResponse(response, 256 * 1024)
  requireData(data.genesis === genesis && data.account === account,
    "The history service returned a different network or account.")
  requireData(isHeight(data.indexedHeight) && isHeight(data.asOfHeight) &&
    data.asOfHeight <= data.indexedHeight && Array.isArray(data.activity) &&
    data.activity.length <= PAGE_SIZE && (data.nextCursor === null || typeof data.nextCursor === "string"),
  "Incomplete account history response.")
  return {
    rows: data.activity.map(tx => accountRow(tx, account)).filter(Boolean),
    through: data.asOfHeight, stale: data.stale, next: data.nextCursor,
  }
}

// Local nodes have no address index. Decode the direct transfer and use its economic
// receipt at the inclusion block to establish the actual sender and result.
function directTransfer(r, asset) {
  return { action: "transfer", to: toHex(r.take(32)), amountGrains: String(r.u64()), asset }
}

function signedAction(r) {
  const action = r.byte()
  if (action === 0) return { action: "bond" }
  if (action === 1) return { action: "nominate" }
  if (action === 2) return directTransfer(r, "SILT")
  requireData(action === 3, "Unsupported Silt transaction format.")
  const fee = r.byte()
  requireData(fee <= 4, "Unsupported Silt fee format.")
  if (fee === 3 || fee === 4) r.take(32)
  if (fee === 1 || fee === 4) {
    r.ticker()
    r.u64()
    r.u64()
    r.opt(() => r.u64())
    r.u32()
  }
  const call = r.byte()
  if (call === 3) return directTransfer(r, "SILT")
  if (call === 0) {
    const op = r.byte()
    return op === 1 ? directTransfer(r, r.ticker()) : { action: "subnet operation" }
  }
  const names = { 1: "market operation", 2: "service", 4: "fee grant", 5: "revoke fee grant",
    6: "chain staking", 7: "subnet staking", 8: "subnet epoch", 9: "reward purchase plan", 10: "account migration" }
  return { action: names[call] || "economic transaction" }
}

async function blockTransaction(snap, wire, account, height) {
  const r = new Reader(wire)
  const length = r.count(4 * 1024 * 1024)
  requireData(length === r.bytes.length - r.i && r.byte() === 5 && r.byte() === 2,
    "Unsupported Silt block format.")
  if (r.byte() !== 1) return null // Stage, steward and upgrade calls are not account transactions.
  const digest = blake2AsU8a(r.bytes.subarray(r.i), 256)
  const txId = toHex(digest)
  const nonce = r.u64()
  const action = signedAction(r)
  const receipt = await query(snap, 5, digest)
  requireData(receipt.flag() && toHex(receipt.take(32)) === txId, "The block's transaction receipt is missing.")
  const sender = toHex(receipt.take(32))
  requireData(receipt.u64() === nonce, "The transaction receipt nonce differs from the block.")
  const feeGrains = String(receipt.u64())
  receipt.take(16) // Alpha sold to cover the fee and corresponding change.
  const error = receipt.opt(() => new TextDecoder().decode(receipt.take(receipt.count(192))))
  receipt.done()
  if (account !== sender && (error !== null || account !== action.to)) return null
  return accountRow({
    txId, extrinsicHash: toHex(blake2AsU8a(r.bytes, 256)), account: sender, height, status: "provisional", success: error === null, feeGrains, error,
    action: action.action, transfers: action.to ? [{ ...action, from: sender }] : [],
  }, account)
}

export async function scanAccountHistory(snap, account, cursor, signal, cache) {
  let height = cursor?.height ?? snap.height
  let hash = cursor?.hash ?? snap.at
  if (cursor && (height > snap.height || await snap.call("chain_getBlockHash", height) !== hash))
    throw new HistoryChainChanged()
  const through = height
  const from = Math.max(0, through - BLOCK_WINDOW + 1)
  const rows = []
  while (height >= from) {
    signal.throwIfAborted()
    const cacheKey = account + ":" + hash
    let match = cache.get(cacheKey)
    if (!match) {
      const { block } = await snap.call("chain_getBlock", hash) || {}
      requireData(/^0x[0-9a-f]{1,8}$/i.test(block?.header?.number) &&
        Number.parseInt(block.header.number, 16) === height && HASH.test(block.header.parentHash) &&
        Array.isArray(block.extrinsics), "The node does not have the requested block history.")
      const transactions = []
      for (const wire of block.extrinsics) {
        signal.throwIfAborted()
        const row = await blockTransaction({ call: snap.call, at: hash },
          Array.isArray(wire) ? toHex(wire) : wire, account, height)
        if (row) transactions.push(row)
      }
      match = { parent: block.header.parentHash, rows: transactions.reverse() }
      if (cache.size >= BLOCK_WINDOW * 3) cache.delete(cache.keys().next().value)
      cache.set(cacheKey, match)
    }
    const status = height <= snap.finalHeight ? "finalized" : "provisional"
    rows.push(...match.rows.map(row => ({ ...row, status })))
    hash = match.parent
    height--
  }
  return { rows, from, through, next: height >= 0 ? { height, hash } : null }
}
