// SPDX-License-Identifier: GPL-3.0-or-later
// The account's full Activity: what siltapp's indexer recorded for it (received, sent, swaps,
// staking, rewards), merged with this wallet's own log of what it sent. Pure functions: the
// stream that reads the indexer is in src/ui/state/transactions.ts.
//
// Entries are built from the indexer's structured fields (kind, change, fee, failed), never from
// its English summary: addresses are shown only where the wallet knows the full address, through
// the wallet's own address display.

import type { WalletTransaction } from "@core/domains/transactions/types"
import { type NetworkId, subDTaoTokenId, subNativeTokenId } from "@talismn/chaindata-provider"

/** One row of GET {indexer}/v1/activity/{address}, newest first (siltapp/indexer/store.mjs). */
export type IndexedActivity = {
  hash: string | null
  block: number
  /** chain time, ms */
  time: number
  kind: string
  summary: string
  /** SILT, in grains */
  fee: string | null
  failed: boolean
  /** a batch that ran with some steps failing */
  partial?: { failed: number; total: number } | null
  /** signed grains per asset: "SILT" or "SN<netuid>" */
  change: { asset: string; amount: string }[] | null
  /**
   * A transfer's two sides as full 5… addresses: set on "Received" rows and on a sender's own row
   * that paid exactly one account; null (or absent, on an older indexer) otherwise.
   */
  from?: string | null
  to?: string | null
}

const FULL_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{47,48}$/
const addressOf = (a: unknown) => (typeof a === "string" && FULL_ADDRESS.test(a) ? a : undefined)

/** Rows that record something done to the account by someone else's transaction. */
const NOT_SIGNED = new Set(["Received", "Staking reward", "Buy order filled", "Sell order filled"])

/** The indexer's kinds, in the wallet's words. Kinds not listed are named from the call. */
const TITLES: Record<string, string> = {
  Transfer: "Sent",
  Received: "Received",
  Swap: "Swap",
  "Limit buy": "Buy order",
  "Limit sell": "Sell order",
  "Buy order filled": "Buy order filled",
  "Sell order filled": "Sell order filled",
  "Edit order": "Changed order",
  "Cancel order": "Cancelled order",
  Batch: "Several actions",
  Stake: "Staked",
  Unstake: "Unstaked",
  "Stake behind": "Chose validators",
  "Stop backing": "Stopped backing",
  "Reward destination": "Changed where rewards go",
  "Claim reward": "Claimed rewards",
  "Staking reward": "Staking reward",
  "Register subnet": "Registered subnet",
  "Stake subnet token": "Staked subnet tokens",
  "Unstake subnet token": "Unstaked subnet tokens",
  "SubtensorModule.transfer_alpha": "Sent subnet tokens",
  "SubtensorModule.add_stake": "Staked subnet tokens",
  "SubtensorModule.remove_stake": "Unstaked subnet tokens",
  "SubtensorModule.move_stake": "Moved stake",
  "SubtensorModule.transfer_stake": "Sent stake",
  "SubtensorModule.swap_stake": "Swapped stake",
}

/** "Pallet.some_call" → "Some call"; anything else as it is. */
/**
 * An Activity row's title without its amount, which the row already shows on the right in the
 * one number format (Lee, 4.4): "Send 0.5 SILT to silt_…" → "Send SILT to silt_…", "Buy 2 ORCA
 * (SN2) at 2.1 SILT each, max 4.2 SILT" → "Buy ORCA (SN2)". The details keep the signed text.
 */
export const listTitle = (label: string): string =>
  label
    .replace(/^((?:Buy|Sell) .*?) at .*$/, "$1")
    .replace(/(^|, then [a-z]+ |^[A-Z][a-z]+ )(?:< )?\d[\d,]*(?:\.\d+)? (?=\S)/g, "$1")

export const activityTitle = (kind: string): string => {
  if (TITLES[kind]) return TITLES[kind]
  const call = /^[A-Za-z]+\.([a-z0-9_]+)$/.exec(kind)?.[1]
  if (!call) return kind
  const words = call.replaceAll("_", " ").trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export const tokenIdOfAsset = (networkId: NetworkId, asset: string): string | null => {
  if (asset === "SILT") return subNativeTokenId(networkId)
  const netuid = /^SN(\d+)$/.exec(asset)?.[1]
  return netuid === undefined ? null : subDTaoTokenId(networkId, Number(netuid))
}

const changesOf = (networkId: NetworkId, change: IndexedActivity["change"]) =>
  (change ?? []).flatMap(({ asset, amount }) => {
    const tokenId = tokenIdOfAsset(networkId, asset)
    return tokenId && /^-?\d+$/.test(amount) ? [{ tokenId, amount }] : []
  })

const FAILED = "It failed on the chain. Only the fee was paid."
const partly = (p: { failed: number; total: number }) =>
  `${p.failed} of ${p.total} steps failed. The others went through.`

/** The day an entry falls on, in this computer's time zone. */
const dayOf = (time: number) => {
  const d = new Date(time)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/**
 * The indexer's rows for one account, as Activity entries, newest first. Staking rewards paid on
 * the same day are one entry: a stake behind several validators is paid once by each.
 */
export function indexedTransactions(
  account: string,
  networkId: NetworkId,
  rows: IndexedActivity[]
): WalletTransaction[] {
  const out: WalletTransaction[] = []
  const rewards = new Map<string, { entry: WalletTransaction; count: number }>()
  const seen = new Map<string, number>()
  for (const row of rows) {
    if (!row || typeof row.time !== "number" || typeof row.kind !== "string") continue
    const hash = (row.hash ?? `0x${"0".repeat(64)}`) as `0x${string}`
    const base = {
      platform: "polkadot" as const,
      networkId,
      account,
      hash,
      confirmed: true,
      timestamp: row.time,
      blockNumber: String(row.block),
      indexed: true,
    }
    const changes = row.failed ? [] : changesOf(networkId, row.change)

    if (row.kind === "Staking reward" && !row.failed) {
      const id = `reward:${account}:${dayOf(row.time)}`
      const same = rewards.get(id)
      if (same) {
        same.count++
        const info = same.entry.txInfo as Extract<
          WalletTransaction["txInfo"],
          { type: "silt-change" }
        >
        for (const c of changes) {
          const at = info.changes.find((x) => x.tokenId === c.tokenId)
          if (at) at.amount = String(BigInt(at.amount) + BigInt(c.amount))
          else info.changes.push({ ...c })
        }
        same.entry.note = `${same.count} payouts added up`
        continue
      }
      const entry: WalletTransaction = {
        ...base,
        id,
        status: "success",
        label: activityTitle(row.kind),
        txInfo: { type: "silt-change", changes: changes.map((c) => ({ ...c })) },
      }
      rewards.set(id, { entry, count: 1 })
      out.push(entry)
      continue
    }

    // A signed transaction is known by its hash, as in the wallet's own log; what someone else's
    // transaction did to the account gets an id of its own (one transaction can fill several orders).
    const signed = !NOT_SIGNED.has(row.kind)
    const key = `${hash}:${row.kind}`
    const n = seen.get(key) ?? 0
    seen.set(key, n + 1)
    const id = signed && n === 0 ? hash : `${hash}:${row.kind}:${n}`

    // the other side of a transfer, never the account itself
    const from = addressOf(row.from)
    const to = addressOf(row.to)
    const sides = {
      ...(from && from !== account && { from }),
      ...(to && to !== account && { to }),
    }
    out.push({
      ...base,
      id,
      status: row.failed ? "error" : "success",
      label: activityTitle(row.kind),
      ...(signed && row.fee && /^\d+$/.test(row.fee) && { fee: row.fee }),
      ...(changes.length && { txInfo: { type: "silt-change" as const, changes, ...sides } }),
      ...(row.failed
        ? { error: FAILED }
        : row.partial && row.partial.failed > 0 && { error: partly(row.partial) }),
    })
  }
  return out
}

/**
 * The wallet's own log merged with the indexer's entries, newest first. A transaction this wallet
 * sent shows at once from its log (pending, then its result); once the indexer has it, the indexed
 * entry takes its place, keeping the wallet's own title, site and recipient. What the indexer
 * doesn't have (pending, never included, failed before a block, or newer than the index) stays.
 */
export function mergeActivity(
  local: WalletTransaction[],
  indexed: WalletTransaction[]
): WalletTransaction[] {
  const sameKey = (tx: WalletTransaction) => `${tx.account}|${tx.networkId}|${tx.id}`
  const fromLog = new Map(local.map((tx) => [sameKey(tx), tx]))
  const used = new Set<string>()
  const merged = indexed.map((tx) => {
    const mine = fromLog.get(sameKey(tx))
    if (!mine || mine.hash !== tx.hash) return tx
    used.add(sameKey(tx))
    const to =
      (mine.txInfo?.type === "transfer" ? mine.txInfo.to : undefined) ??
      (tx.txInfo?.type === "silt-change" ? tx.txInfo.to : undefined)
    const txInfo =
      tx.txInfo?.type === "silt-change" && to ? { ...tx.txInfo, to } : (tx.txInfo ?? mine.txInfo)
    return {
      ...tx,
      ...(mine.label && { label: mine.label }),
      ...(mine.siteUrl && { siteUrl: mine.siteUrl }),
      ...(txInfo && { txInfo }),
      // the chain's record is the result; the wallet's own reason for a failure reads better
      ...(tx.status === "error" && mine.error && { error: mine.error }),
    }
  })
  return [...merged, ...local.filter((tx) => !used.has(sameKey(tx)))].sort(
    (a, b) => b.timestamp - a.timestamp
  )
}
