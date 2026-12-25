// SPDX-License-Identifier: GPL-3.0-or-later
import { type DappError, type ErrorCode, type TxStatus, toPageJson } from "@common/siltDapp"
import type { TxOutcome } from "./chain/client"
import type { SendResult } from "./submit"

const err = (code: ErrorCode, message: string): DappError => ({ code, message })

export const pageEvents = (outcome: TxOutcome) =>
  outcome.events.map((e) => ({ pallet: e.pallet, name: e.name, data: toPageJson(e.fields) }))

/**
 * What the site hears about a transaction that was sent. While the result is unknown, or can't be
 * read, that is only that it was sent: an error could make the site ask for the payment again.
 */
export const siteStatus = (id: string, result: SendResult): TxStatus => {
  const { status, hash: txHash } = result
  if (status === "unknown") return { id, status: "submitted", txHash }
  if (status === "unread")
    return {
      id,
      status: "submitted",
      txHash,
      blockHash: result.blockHash,
      blockNumber: result.blockNumber,
    }
  if (status === "expired")
    return {
      id,
      status: "dropped",
      txHash,
      error: err("Dropped", "It was never included in a block. Nothing was paid."),
    }
  const { outcome } = result
  return {
    id,
    status: status === "in-block" ? "in-block" : "failed",
    txHash,
    blockHash: outcome.blockHash,
    blockNumber: outcome.blockNumber,
    fee: outcome.fee?.toString(),
    events: pageEvents(outcome),
    error: outcome.ok ? undefined : err("ChainError", outcome.error ?? "The transaction failed"),
  }
}
