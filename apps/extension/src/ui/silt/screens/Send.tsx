// SPDX-License-Identifier: GPL-3.0-or-later
// Send SILT or free alpha. Staked alpha must be unstaked first (Stake screen).

import { loadSiltCore } from "@common/siltCore"
import { useMemo, useState } from "react"
import { type Payee, resolvePayee } from "../chain/address"
import { transferAlpha, transferSilt } from "../chain/calls"
import { formatAmount, parseAmount } from "../chain/units"
import { useAccounts, useBalance, useCurrentAccount, usePositions, useSubnets } from "../hooks"
import {
  type ActionDraft,
  Amount,
  Banner,
  Button,
  Field,
  Input,
  ReviewPanel,
  Screen,
  Select,
  shorten,
} from "../ui"
import { saveContact } from "./AddressBook"

export function Send() {
  const account = useCurrentAccount()
  const balance = useBalance(account?.address)
  const positions = usePositions(account?.address)
  const subnets = useSubnets()
  const [asset, setAsset] = useState("silt")
  const [to, setTo] = useState("")
  const [amount, setAmount] = useState("")
  const [error, setError] = useState<string>()
  const [draft, setDraft] = useState<ActionDraft>()
  const [saveName, setSaveName] = useState("")
  const known = (useAccounts() ?? []).filter((a) => a.address !== account?.address)
  const toName = known.find((a) => a.address === to)?.name

  const netuid = asset === "silt" ? undefined : Number(asset)
  const position = positions.data?.find((p) => p.netuid === netuid)
  const symbol = subnets.data?.find((s) => s.netuid === netuid)?.symbol ?? `SN${netuid}`
  const available = netuid === undefined ? (balance.data?.free ?? 0n) : (position?.free ?? 0n)
  const unit = netuid === undefined ? "SILT" : symbol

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
      <Screen title="Send" back="/">
        <ReviewPanel account={account} draft={draft} onClose={() => setDraft(undefined)} />
      </Screen>
    )

  return (
    <Screen title="Send" back="/">
      <Field label="Asset">
        <Select value={asset} onChange={(e) => setAsset(e.target.value)}>
          <option value="silt">SILT</option>
          {positions.data
            ?.filter((p) => p.free > 0n)
            .map((p) => (
              <option key={p.netuid} value={String(p.netuid)}>
                Free alpha, SN{p.netuid} ({formatAmount(p.free)})
              </option>
            ))}
        </Select>
      </Field>
      <Field
        label="To"
        hint={toName ? `${toName}` : "A Silt address (starts with 5), or pick a saved one"}
      >
        <Input
          list="send-to"
          value={to}
          onChange={(e) => setTo(e.target.value.trim())}
          placeholder="5…"
          className="font-mono"
        />
        <datalist id="send-to">
          {known.map((a) => (
            <option key={a.address} value={a.address}>
              {a.type === "contact" ? a.name : `${a.name} (yours)`}
            </option>
          ))}
        </datalist>
      </Field>
      {to.length > 40 && !toName && (
        <div className="flex gap-2">
          <Input
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder="Name, to save this address"
          />
          <Button
            kind="secondary"
            className="w-24 shrink-0"
            disabled={!saveName.trim()}
            onClick={() =>
              saveContact(to, saveName).then(
                () => setSaveName(""),
                (e) => setError(e instanceof Error ? e.message : String(e))
              )
            }
          >
            Save
          </Button>
        </div>
      )}
      <Field
        label="Amount"
        hint={
          <>
            Available: <Amount grains={available} unit={unit} />{" "}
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
      {netuid !== undefined && (
        <Banner kind="info">
          Only free alpha can be sent. Unstake first to send staked alpha.
        </Banner>
      )}
      {error && <Banner kind="error">{error}</Banner>}
      <Button
        disabled={!to || !parsed || parsed > available}
        onClick={async () => {
          setError(undefined)
          let payee: Payee
          try {
            payee = resolvePayee(await loadSiltCore(), to)
          } catch (e) {
            setError((e as Error).message)
            return
          }
          const dest = payee.account
          const toLines: [string, React.ReactNode][] = [
            [
              "To",
              <span key="t" className="font-mono text-xs">
                {dest}
              </span>,
            ],
            ...(payee.receiving
              ? ([
                  [
                    "Receiving address",
                    <span key="r" className="font-mono text-xs">
                      {payee.receiving}
                    </span>,
                  ],
                ] as [string, React.ReactNode][])
              : []),
          ]
          if (dest === account.address) {
            setError("That is this account's own address.")
            return
          }
          const value = parsed!
          setDraft(
            netuid === undefined
              ? {
                  call: transferSilt(dest, value),
                  summary: `Send ${formatAmount(value)} SILT to ${shorten(dest)}`,
                  lines: [["Send", <Amount key="a" grains={value} unit="SILT" />], ...toLines],
                  spendSilt: value,
                }
              : {
                  call: transferAlpha(dest, netuid, value),
                  summary: `Send ${formatAmount(value)} ${symbol} (SN${netuid}) to ${shorten(dest)}`,
                  lines: [
                    ["Send", <Amount key="a" grains={value} unit={`${symbol} SN${netuid}`} />],
                    ...toLines,
                  ],
                }
          )
        }}
      >
        Review
      </Button>
    </Screen>
  )
}
