// SPDX-License-Identifier: GPL-3.0-or-later
// Activity: transactions this wallet sent on Silt v2, and the account's history from the Silt
// history API (siltapp.io's indexer, mainnet blocks up to 400,000).
import { loadSiltCore } from "@common/siltCore"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { formatAmount } from "../chain/units"
import { useCurrentAccount, useNetwork } from "../hooks"
import { type ActivityEntry, readActivity } from "../settings"
import { Banner, Card, cx, Empty, ExplorerLink, Spinner, shorten, Tabs } from "../ui"

type HistoryItem = {
  type: "mining" | "transaction"
  height: number
  status: string
  amountGrains?: string
  action?: string
  role?: string
  success?: boolean
  error?: string
  fee?: string
  txId?: string
  extrinsicHash?: string
  amount?: string
}

const toHex = (b: Uint8Array) =>
  `0x${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`

function HistoryList({ address }: { address: string }) {
  const network = useNetwork()
  const history = useQuery({
    queryKey: ["history", network?.history, address],
    enabled: !!network?.history,
    queryFn: async () => {
      const core = await loadSiltCore()
      const id = toHex(core.ss58Decode(address))
      const res = await fetch(`${network!.history}/accounts/${id}?limit=25`)
      const body = await res.json()
      if (!res.ok) throw new Error(body?.error ?? `History API answered ${res.status}`)
      return body as {
        activity: HistoryItem[]
        asOfHeight: number
        mining: { blocks: number; totalGrains: string }
      }
    },
  })
  if (history.error)
    return <Banner kind="warn">The history API is unreachable: {history.error.message}</Banner>
  const data = history.data
  if (!data) return <Spinner />
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[11px] text-sub">
        Silt mainnet history to block #{data.asOfHeight.toLocaleString()}
        {data.mining?.blocks > 0 &&
          ` · mined ${data.mining.blocks} blocks (${formatAmount(BigInt(data.mining.totalGrains))} SILT)`}
      </p>
      {data.activity.length === 0 && <Empty>No history for this account.</Empty>}
      {data.activity.map((a, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: one block can hold several entries; the list is replaced, never reordered
        <Card key={`${a.height}-${i}`} className="flex items-center gap-3 py-3">
          <span
            className={cx(
              "h-2 w-2 rounded-full",
              a.type === "mining" || a.success ? "bg-bid" : "bg-ask"
            )}
          />
          <div className="flex flex-1 flex-col text-sm">
            <span>
              {a.type === "mining" ? "Block reward" : (a.action ?? "Transaction")}
              {a.role ? ` · ${a.role}` : ""}
            </span>
            <span className="text-[11px] text-sub">
              <ExplorerLink path={`blocks/${a.height}`}>#{a.height.toLocaleString()}</ExplorerLink>{" "}
              · {a.status}
            </span>
          </div>
          {a.amountGrains && (
            <span className="text-sm tabular-nums">
              {formatAmount(BigInt(a.amountGrains))} SILT
            </span>
          )}
        </Card>
      ))}
      <ExplorerLink path={`accounts/${address}`}>Open this account on siltapp.io →</ExplorerLink>
    </div>
  )
}

function SentList({ address }: { address: string }) {
  const [entries, setEntries] = useState<ActivityEntry[]>()
  useEffect(() => {
    const load = () => readActivity(address).then(setEntries)
    load()
    const on = (c: Record<string, unknown>) => "siltActivity" in c && load()
    chrome.storage.onChanged.addListener(on)
    return () => chrome.storage.onChanged.removeListener(on)
  }, [address])
  if (!entries) return <Spinner />
  if (!entries.length) return <Empty>Nothing sent from this wallet yet.</Empty>
  return (
    <div className="flex flex-col gap-2">
      {entries.map((e) => (
        <Card key={e.hash} className="flex items-center gap-3 py-3">
          <span className={cx("h-2 w-2 rounded-full", e.ok ? "bg-bid" : "bg-ask")} />
          <div className="flex min-w-0 flex-1 flex-col text-sm">
            <span className="truncate">{e.title}</span>
            <span className="text-[11px] text-sub">
              #{e.blockNumber.toLocaleString()} · {new Date(e.at).toLocaleString()} ·{" "}
              <ExplorerLink path={`search/${e.hash}`}>{shorten(e.hash, 6)}</ExplorerLink>
              {e.error && <> · {e.error}</>}
            </span>
          </div>
          {e.fee && (
            <span className="text-[11px] text-sub">fee {formatAmount(BigInt(e.fee), 6)}</span>
          )}
        </Card>
      ))}
    </div>
  )
}

export function Activity() {
  const account = useCurrentAccount()
  const [tab, setTab] = useState<"sent" | "history">("sent")
  if (!account) return null
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <h1 className="font-semibold text-base">Activity</h1>
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          ["sent", "From this wallet"],
          ["history", "Mainnet history"],
        ]}
      />
      {tab === "sent" ? (
        <SentList address={account.address} />
      ) : (
        <HistoryList address={account.address} />
      )}
    </div>
  )
}
