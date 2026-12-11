// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { api } from "../../api"
import { useChainInfo, useNetwork, useSettings } from "../hooks"
import { type Network, PRESETS, updateSettings, writeNetwork } from "../settings"
import { Banner, Button, Card, errorText, Field, Input, Row, Screen, Select } from "../ui"

function NetworkCard() {
  const network = useNetwork()
  const info = useChainInfo()
  const [draft, setDraft] = useState<Network>()
  const [error, setError] = useState<string>()
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    if (network && !draft) setDraft(network)
  }, [network, draft])
  if (!draft) return null
  // Changing a preset's node or genesis makes it a custom node, so a later version can update
  // the presets without overwriting the user's own choice.
  const custom = draft.id === "custom" ? {} : { id: "custom" as const, name: "Custom node" }
  const set = (change: Partial<Network>) => {
    setSaved(false)
    setDraft({ ...draft, ...change })
  }
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold text-sm">Network</h2>
      <Field label="Chain">
        <Select
          value={draft.id}
          onChange={(e) => {
            const preset = PRESETS.find((p) => p.id === e.target.value)
            set(preset ?? { id: "custom", name: "Custom node" })
          }}
        >
          {PRESETS.map((p) =>
            p.endpoint ? (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ) : (
              // Mainnet has no public node until the v2 genesis is published.
              <option key={p.id} value={p.id} disabled>
                {p.name}: from launch day
              </option>
            )
          )}
          <option value="custom">Custom node</option>
        </Select>
      </Field>
      <Field
        label="Node address"
        hint={
          draft.id === "mainnet" && !draft.endpoint
            ? "The public Silt v2 node is published with the v2 genesis. Enter a node you trust meanwhile."
            : undefined
        }
      >
        <Input
          value={draft.endpoint}
          onChange={(e) => set({ endpoint: e.target.value, ...custom })}
          placeholder="wss://…"
          className="font-mono text-xs"
        />
      </Field>
      <Field
        label="Expected genesis hash (optional)"
        hint="Pin it to refuse a node on another chain."
      >
        <Input
          value={draft.genesis ?? ""}
          onChange={(e) => set({ genesis: e.target.value.trim() || null, ...custom })}
          placeholder="0x…"
          className="font-mono text-xs"
        />
      </Field>
      <Field label="History API">
        <Input
          value={draft.history}
          onChange={(e) => set({ history: e.target.value.trim() })}
          className="font-mono text-xs"
        />
      </Field>
      <Field label="Explorer">
        <Input
          value={draft.explorer}
          onChange={(e) => set({ explorer: e.target.value.trim() })}
          className="font-mono text-xs"
        />
      </Field>
      {error && <Banner kind="error">{error}</Banner>}
      {saved && <Banner kind="ok">Saved.</Banner>}
      <Button
        onClick={async () => {
          setError(undefined)
          try {
            await writeNetwork(draft)
            setSaved(true)
          } catch (e) {
            setError(errorText(e))
          }
        }}
      >
        Save network
      </Button>
      {info.data && (
        <div className="text-[11px] text-sub">
          <Row label="Connected">
            spec {info.data.spec} · block #{info.data.best.toLocaleString()}
          </Row>
          <Row label="Genesis">
            <span className="font-mono">{info.data.genesis.slice(0, 18)}…</span>
          </Row>
        </div>
      )}
    </Card>
  )
}

function SecurityCard() {
  const settings = useSettings()
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string }>()
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold text-sm">Security</h2>
      <Field label="Lock automatically after">
        <Select
          value={settings?.autoLockMinutes ?? 15}
          onChange={(e) => updateSettings({ autoLockMinutes: Number(e.target.value) })}
        >
          {[5, 15, 30, 60, 240].map((m) => (
            <option key={m} value={m}>
              {m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? "s" : ""}`}
            </option>
          ))}
          <option value={0}>Never</option>
        </Select>
      </Field>
      <details className="text-sm">
        <summary className="cursor-pointer text-accent">Change password</summary>
        <div className="mt-3 flex flex-col gap-2">
          <Input
            type="password"
            placeholder="Current password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
          <Input
            type="password"
            placeholder="New password (8+ characters)"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
          <Input
            type="password"
            placeholder="Confirm new password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          <Button
            disabled={!current || next.length < 8 || next !== confirm}
            onClick={async () => {
              try {
                await api.changePassword(current, next, confirm)
                setMessage({ kind: "ok", text: "Password changed." })
                setCurrent("")
                setNext("")
                setConfirm("")
              } catch (e) {
                setMessage({ kind: "error", text: errorText(e) })
              }
            }}
          >
            Change password
          </Button>
          {message && <Banner kind={message.kind}>{message.text}</Banner>}
        </div>
      </details>
      <label className="flex items-center justify-between text-sm">
        Developer details
        <input
          type="checkbox"
          checked={!!settings?.developerMode}
          onChange={(e) => updateSettings({ developerMode: e.target.checked })}
        />
      </label>
      <Button kind="secondary" onClick={() => api.lock()}>
        Lock now
      </Button>
    </Card>
  )
}

function ResetCard() {
  const [typed, setTyped] = useState("")
  return (
    <Card className="flex flex-col gap-2">
      <h2 className="font-semibold text-sm">Reset wallet</h2>
      <p className="text-sub text-xs">
        Deletes every account and the password from this browser. You need your recovery phrases to
        get the accounts back.
      </p>
      <Input
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        placeholder='Type "reset" to confirm'
      />
      <Button kind="danger" disabled={typed !== "reset"} onClick={() => api.resetWallet()}>
        Reset wallet
      </Button>
    </Card>
  )
}

export function Settings({ frame }: { frame: string }) {
  const navigate = useNavigate()
  return (
    <Screen title="Settings">
      {frame === "popup" && (
        <Card className="flex flex-col p-1">
          {[
            ["/accounts", "Accounts"],
            ["/send", "Send"],
            ["/receive", "Receive"],
            ["/contacts", "Address book"],
            ["/sites", "Connected sites"],
            ["/about", "About Silt Wallet"],
          ].map(([to, label]) => (
            <button
              key={to}
              type="button"
              onClick={() => navigate(to)}
              className="flex justify-between rounded-xl px-3 py-2.5 text-left text-sm hover:bg-second"
            >
              {label} <span className="text-sub">›</span>
            </button>
          ))}
        </Card>
      )}
      {frame !== "popup" && (
        <Button kind="secondary" onClick={() => navigate("/accounts")}>
          Manage accounts
        </Button>
      )}
      <NetworkCard />
      <SecurityCard />
      <Card>
        <Row label="Language">English</Row>
      </Card>
      <ResetCard />
    </Screen>
  )
}
