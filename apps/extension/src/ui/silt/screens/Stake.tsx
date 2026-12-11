// SPDX-License-Identifier: GPL-3.0-or-later
// Stake free alpha to a validator, or unstake it back to free. Neither trades: on Silt there
// are no pools, so stake and unstake move alpha you already hold.
import { useEffect, useMemo, useState } from "react"
import { stakeAlpha, unstakeAlpha } from "../chain/calls"
import { formatAmount, parseAmount } from "../chain/units"
import { useCurrentAccount, useHotkeys, usePositions, useSubnets } from "../hooks"
import {
  type ActionDraft,
  Amount,
  Banner,
  Button,
  Card,
  Empty,
  Field,
  Input,
  ReviewPanel,
  Row,
  Screen,
  Select,
  shorten,
  Tabs,
} from "../ui"
import { SiltStaking } from "./Staking"

export function AlphaStake() {
  const account = useCurrentAccount()
  const positions = usePositions(account?.address)
  const subnets = useSubnets()
  const [mode, setMode] = useState<"stake" | "unstake">("stake")
  const [netuid, setNetuid] = useState<number>()
  const hotkeys = useHotkeys(netuid)
  const [hotkey, setHotkey] = useState("")
  const [amount, setAmount] = useState("")
  const [draft, setDraft] = useState<ActionDraft>()

  useEffect(() => {
    if (netuid === undefined && positions.data?.length) setNetuid(positions.data[0].netuid)
  }, [positions.data, netuid])

  const position = positions.data?.find((p) => p.netuid === netuid)
  const symbol =
    subnets.data?.find((s) => s.netuid === netuid)?.symbol ??
    (netuid === undefined ? "alpha" : `SN${netuid}`)
  const stakedHere = position?.staked.find((s) => s.hotkey === hotkey)?.amount ?? 0n
  const available = mode === "stake" ? (position?.free ?? 0n) : stakedHere

  useEffect(() => {
    // Default to the validator you already stake with when unstaking, else the largest.
    if (mode === "unstake" && position?.staked.length) setHotkey(position.staked[0].hotkey)
    else if (mode === "stake" && hotkeys.data?.length && !hotkey) setHotkey(hotkeys.data[0].hotkey)
  }, [mode, position, hotkeys.data, hotkey])

  const parsed = useMemo(() => {
    try {
      return amount ? parseAmount(amount) : undefined
    } catch {
      return null
    }
  }, [amount])

  if (!account) return null
  if (draft)
    return (
      <ReviewPanel
        account={account}
        draft={draft}
        onClose={() => setDraft(undefined)}
        onDone={() => setAmount("")}
      />
    )

  return (
    <>
      <Tabs
        value={mode}
        onChange={setMode}
        options={[
          ["stake", "Stake"],
          ["unstake", "Unstake"],
        ]}
      />
      {positions.data && positions.data.length === 0 ? (
        <Empty>You hold no alpha yet. Buy alpha in Trade; buys are staked by default.</Empty>
      ) : (
        <>
          <Field label="Subnet">
            <Select
              value={netuid ?? ""}
              onChange={(e) => {
                setNetuid(Number(e.target.value))
                setHotkey("")
              }}
            >
              {positions.data?.map((p) => (
                <option key={p.netuid} value={p.netuid}>
                  SN{p.netuid} · {subnets.data?.find((s) => s.netuid === p.netuid)?.name ?? ""} ·
                  free {formatAmount(p.free)} · staked {formatAmount(p.stakedTotal)}
                </option>
              ))}
            </Select>
          </Field>
          {mode === "stake" ? (
            <Field
              label="Validator hotkey"
              hint="Validators on this subnet, largest stake first. Or paste a hotkey."
            >
              <Input
                list="hotkeys"
                value={hotkey}
                onChange={(e) => setHotkey(e.target.value.trim())}
                className="font-mono text-xs"
                placeholder="5…"
              />
              <datalist id="hotkeys">
                {hotkeys.data?.map((h) => (
                  <option
                    key={h.hotkey}
                    value={h.hotkey}
                  >{`${formatAmount(h.stake)} ${symbol} staked`}</option>
                ))}
              </datalist>
            </Field>
          ) : (
            <Field label="Staked with">
              <Select value={hotkey} onChange={(e) => setHotkey(e.target.value)}>
                {position?.staked.map((s) => (
                  <option key={s.hotkey} value={s.hotkey}>
                    {shorten(s.hotkey, 8)} · {formatAmount(s.amount)} {symbol}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field
            label={`Amount (${symbol})`}
            hint={
              <>
                Available: <Amount grains={available} unit={symbol} />{" "}
                <button
                  type="button"
                  className="ml-1 text-accent"
                  onClick={() => setAmount(formatAmount(available, 9).replace(/,/g, ""))}
                >
                  Max
                </button>
              </>
            }
            error={
              parsed === null
                ? "Enter an amount such as 1.5"
                : parsed !== undefined && parsed > available
                  ? "More than you have"
                  : undefined
            }
          >
            <Input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              placeholder="0.0"
            />
          </Field>
          <Button
            disabled={!hotkey || !parsed || parsed > available || netuid === undefined}
            onClick={() => {
              const value = parsed!
              const n = netuid!
              setDraft({
                call:
                  mode === "stake" ? stakeAlpha(hotkey, n, value) : unstakeAlpha(hotkey, n, value),
                summary: `${mode === "stake" ? "Stake" : "Unstake"} ${formatAmount(value)} ${symbol} on SN${n}`,
                lines: [
                  [
                    mode === "stake" ? "Stake" : "Unstake",
                    <Amount key="a" grains={value} unit={`${symbol} SN${n}`} />,
                  ],
                  [
                    "Validator",
                    <span key="h" className="font-mono text-xs">
                      {shorten(hotkey, 8)}
                    </span>,
                  ],
                ],
              })
            }}
          >
            Review
          </Button>
          <Banner kind="info">
            Staking moves free alpha to a validator; unstaking makes it free again. Neither buys or
            sells.
          </Banner>
          {position && position.staked.length > 0 && (
            <Card>
              <h2 className="mb-1 font-semibold text-sub text-xs">
                Your stake on SN{position.netuid}
              </h2>
              {position.staked.map((s) => (
                <Row
                  key={s.hotkey}
                  label={<span className="font-mono text-xs">{shorten(s.hotkey, 8)}</span>}
                >
                  <Amount grains={s.amount} unit={symbol} />
                </Row>
              ))}
            </Card>
          )}
        </>
      )}
    </>
  )
}

/** Stake: SILT by nominating validators (D4), or subnet alpha to a subnet validator (D6). */
export function Stake() {
  const [kind, setKind] = useState<"silt" | "alpha">("silt")
  return (
    <Screen title="Stake">
      <Tabs
        value={kind}
        onChange={setKind}
        options={[
          ["silt", "SILT"],
          ["alpha", "Alpha"],
        ]}
      />
      {kind === "silt" ? <SiltStaking /> : <AlphaStake />}
    </Screen>
  )
}
