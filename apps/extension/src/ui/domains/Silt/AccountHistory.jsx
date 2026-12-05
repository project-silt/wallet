import { encodeAddress } from "@polkadot/util-crypto"
import { useEffect, useRef, useState } from "react"

import { idFor, transactionHistory } from "./ledger"
import { HistoryChainChanged } from "./chain/account-history.js"

function HistoryRow({ row, account, units }) {
  const transfer = row.transfer
  const self = transfer?.from === account && transfer?.to === account
  const incoming = transfer?.to === account
  const direction = self ? "Transfer to self" : incoming ? "Received" : "Sent"
  const title = transfer ? direction : row.action.charAt(0).toUpperCase() + row.action.slice(1)
  return <li>
    <details>
      <summary>
        <strong>{title}{transfer && " · " + units(transfer.amountGrains) + " " + transfer.asset}</strong>
        <span className="silt-muted">{row.failed ? "Failed · " : ""}{row.status === "finalized" ? "Finalized" : "Mined"} · Block {row.height.toLocaleString()}</span>
      </summary>
      <dl className="silt-history-details">
        {transfer && !self && <div><dt>{incoming ? "From" : "To"}</dt><dd>{encodeAddress(incoming ? transfer.from : transfer.to, 42)}</dd></div>}
        {(!incoming || self) && <div><dt>Fee</dt><dd>{units(row.fee)} SILT</dd></div>}
        {row.failed && row.error && <div><dt>Reason</dt><dd>{row.error}</dd></div>}
        <div><dt>Transaction ID</dt><dd>{row.id}</dd></div>
      </dl>
    </details>
  </li>
}

export function AccountHistory({ address, receipt, units }) {
  const [cursors, setCursors] = useState([null])
  const cursor = cursors.at(-1)
  const [refresh, setRefresh] = useState(0)
  const [page, setPage] = useState(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(true)
  // This view remounts for each network or account.
  const blocks = useRef(new Map())
  useEffect(() => {
    const controller = new AbortController()
    let loading = false
    async function load() {
      if (loading) return
      loading = true
      try {
        const result = await transactionHistory(address, cursor, controller.signal, blocks.current)
        if (!controller.signal.aborted) {
          setPage(result)
          setError("")
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          // A provisional transfer can be reorganized out. Discard the old page
          // when it cannot be refreshed instead of implying it is still current.
          setPage(null)
          setError(cause)
        }
      } finally {
        loading = false
        if (!controller.signal.aborted) setBusy(false)
      }
    }
    setPage(null)
    setBusy(true)
    setError("")
    void load()
    const timer = !cursor && setInterval(() => { if (!document.hidden) void load() }, 15000)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [address, cursor, refresh])

  const account = "0x" + idFor(address)
  const latest = () => {
    setCursors([null])
    setRefresh(n => n + 1)
  }
  const localOnly = receipt && !cursor && !busy &&
    !page?.rows.some(row => row.height === receipt.height && row.extrinsicHash === receipt.hash)
  return <section id="silt-history" className="silt-position-card" aria-labelledby="silt-history-title" aria-busy={busy}>
    <h2 id="silt-history-title">Recent transactions</h2>
    <div className="silt-muted" role="status">
      {busy ? "Reading transaction history…" : error ? "Could not load transaction history. " + error.message :
        typeof page?.from === "number" ? "Blocks " + page.from.toLocaleString() + "–" + page.through.toLocaleString() :
        page && "Indexed through block " + page.through.toLocaleString() + (page.stale ? " · Index update delayed" : "")}
    </div>
    {page?.rows.length > 0 && <ul className="silt-history-list">
      {page.rows.map(row => <HistoryRow key={row.id} row={row} account={account} units={units} />)}
    </ul>}
    {page && !page.rows.length && <p>{page.from !== undefined ? "No transactions for this account in these blocks." : "No transactions for this account in the indexed history."}</p>}
    {localOnly && <p className="silt-muted">Latest receipt on this device · {receipt.error || "Finalized"} · Block {receipt.height.toLocaleString()}</p>}
    <div className="silt-pager">
      {cursor && <button type="button" disabled={busy} onClick={latest}>Back to latest</button>}
      {cursors.length > 2 && !(error instanceof HistoryChainChanged) && <button type="button" disabled={busy}
        onClick={() => setCursors(cursors.slice(0, -1))}>Previous page</button>}
      {(!cursor || (error && !(error instanceof HistoryChainChanged))) && <button type="button" disabled={busy}
        onClick={() => setRefresh(n => n + 1)}>{error ? "Retry history" : "Refresh history"}</button>}
      {page?.next && <button type="button" id="silt-history-older" disabled={busy} onClick={() => setCursors([...cursors, page.next])}>Older {page.from === undefined ? "transactions" : "blocks"}</button>}
    </div>
  </section>
}
