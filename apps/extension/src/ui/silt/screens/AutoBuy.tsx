// SPDX-License-Identifier: GPL-3.0-or-later
// Staker auto-buy settings (plan task D5, silt/NPOS.md 8): a share of each staking payout buys
// subnet alpha on the order book, pooled with other stakers, spread over hours and capped near the
// day's average price. Shown only when the chain has the AutoBuy pallet: if auto-buy is cut from
// genesis (A7), this hides itself and comes back with the runtime upgrade, no wallet release needed.
import { useEffect, useState } from "react"
import { setAutoBuyPlan } from "../chain/calls"
import { useAutoBuy, useCurrentAccount, useSubnets } from "../hooks"
import {
  type ActionDraft,
  Banner,
  Button,
  Card,
  Empty,
  Input,
  ReviewPanel,
  Select,
  Spinner,
} from "../ui"

const MAX_PLAN = 8

export function AutoBuy() {
  const account = useCurrentAccount()
  const state = useAutoBuy(account?.address)
  const subnets = useSubnets()
  const [rows, setRows] = useState<[number, string, number][]>()
  const [nextKey, setNextKey] = useState(1000)
  const [draft, setDraft] = useState<ActionDraft>()

  useEffect(() => {
    if (state.data && rows === undefined)
      setRows(state.data.plan.map(([n, p], i) => [n, String(p), i]))
  }, [state.data, rows])

  if (!account) return null
  if (!state.data || rows === undefined) return <Spinner />
  if (!state.data.available)
    return (
      <Empty>
        Auto-buy isn't on this chain yet. It comes with a runtime upgrade before day 90; your
        staking works the same without it.
      </Empty>
    )
  if (draft)
    return (
      <ReviewPanel
        account={account}
        draft={draft}
        onClose={() => {
          // Reload the form from the chain only after the result has been seen.
          setDraft(undefined)
          setRows(undefined)
        }}
      />
    )

  const plan = rows.map(([n, p]) => [n, Number(p)] as [number, number])
  const total = plan.reduce((s, [, p]) => s + (Number.isFinite(p) ? p : 0), 0)
  const bad = plan.some(([, p]) => !Number.isInteger(p) || p < 0 || p > 100)
  const dup = new Set(plan.map(([n]) => n)).size !== plan.length
  const unchanged =
    JSON.stringify(plan.filter(([, p]) => p > 0)) === JSON.stringify(state.data.plan)
  const options = subnets.data ?? []
  const hours = Math.round((state.data.window * 3) / 3600)

  return (
    <>
      <p className="text-sub text-xs">
        Turn part of each staking payout into subnet alpha. The chain pools everyone's share per
        subnet and buys on the order book over about {hours} hours, never more than{" "}
        {Math.round(state.data.maxPremium * 100)}% over the day's average price. What it can't buy
        carries to the next round. Bought alpha is staked to your auto-stake validator, or kept
        free.
      </p>
      <Card className="flex flex-col gap-2">
        {rows.length === 0 && (
          <p className="text-sm text-sub">Off. All rewards are paid in SILT.</p>
        )}
        {rows.map(([n, p, key], i) => (
          <div key={key} className="grid grid-cols-[1fr_5rem_2rem] items-center gap-2">
            <Select
              value={n}
              onChange={(e) =>
                setRows(rows.map((r, j) => (j === i ? [Number(e.target.value), r[1], r[2]] : r)))
              }
            >
              {options.map((s) => (
                <option key={s.netuid} value={s.netuid}>
                  {s.glyph} {s.symbol} · {s.name}
                </option>
              ))}
            </Select>
            <Input
              value={p}
              inputMode="numeric"
              aria-label="Percent of rewards"
              onChange={(e) =>
                setRows(rows.map((r, j) => (j === i ? [r[0], e.target.value, r[2]] : r)))
              }
            />
            <button
              type="button"
              className="text-sub"
              aria-label="Remove"
              onClick={() => setRows(rows.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          className="text-left text-accent text-xs disabled:opacity-40"
          disabled={rows.length >= MAX_PLAN || !options.length}
          onClick={() => {
            const used = new Set(rows.map(([x]) => x))
            const next = options.find((s) => !used.has(s.netuid)) ?? options[0]
            setRows([...rows, [next.netuid, "10", nextKey]])
            setNextKey(nextKey + 1)
          }}
        >
          + Add a subnet {rows.length >= MAX_PLAN ? "(8 at most)" : ""}
        </button>
        <p className="text-sub text-xs">Total: {total}% of rewards · the rest is paid in SILT</p>
      </Card>
      {total > 100 && <Banner kind="warn">The total can't be over 100%.</Banner>}
      {bad && <Banner kind="warn">Use whole percents from 0 to 100.</Banner>}
      {dup && <Banner kind="warn">Each subnet once.</Banner>}
      <div className="grid grid-cols-2 gap-2">
        <Button
          kind="secondary"
          disabled={!state.data.plan.length}
          onClick={() => setDraft({ call: setAutoBuyPlan([]), summary: "Turn off auto-buy" })}
        >
          Turn off
        </Button>
        <Button
          disabled={total > 100 || bad || dup || unchanged}
          onClick={() =>
            setDraft({
              call: setAutoBuyPlan(plan.filter(([, p]) => p > 0)),
              summary: "Set auto-buy plan",
            })
          }
        >
          Save plan
        </Button>
      </div>
    </>
  )
}
