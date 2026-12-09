// SPDX-License-Identifier: GPL-3.0-or-later
import type { Account } from "@talismn/keyring"
import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { api } from "../../api"
import { useAccounts, useCurrentAccount } from "../hooks"
import { updateSettings } from "../settings"
import { Banner, Button, Card, Copy, errorText, Identicon, Input, Screen, Tabs } from "../ui"
import { CreateAccount, ImportAccount, WatchAddress } from "./Onboarding"
import { AccountKind } from "./Portfolio"

function AccountCard({ account, current }: { account: Account; current: boolean }) {
  const [open, setOpen] = useState<"rename" | "phrase" | "export" | "forget">()
  const [name, setName] = useState(account.name)
  const [password, setPassword] = useState("")
  const [backupPassword, setBackupPassword] = useState("")
  const [phrase, setPhrase] = useState<string>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const legacy = account.type === "keypair" && account.curve === "silt-legacy-mldsa65"
  const mnemonicId = account.type === "keypair" ? account.mnemonicId : undefined

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(undefined)
    try {
      await fn()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const toggle = (k: typeof open) => {
    setOpen(open === k ? undefined : k)
    setError(undefined)
    setPhrase(undefined)
    setPassword("")
  }

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Identicon address={account.address} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2 font-semibold text-sm">
            {account.name} <AccountKind account={account} />
            {current && <span className="text-[10px] text-accent">current</span>}
          </span>
          <span className="truncate font-mono text-[11px] text-sub">{account.address}</span>
        </div>
        <Copy text={account.address} />
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {!current && (
          <button
            type="button"
            className="text-accent"
            onClick={() => updateSettings({ selectedAccount: account.address })}
          >
            Use
          </button>
        )}
        <button type="button" className="text-accent" onClick={() => toggle("rename")}>
          Rename
        </button>
        {mnemonicId && (
          <button type="button" className="text-accent" onClick={() => toggle("phrase")}>
            Show recovery phrase
          </button>
        )}
        {legacy && (
          <button type="button" className="text-accent" onClick={() => toggle("export")}>
            Export 3.x backup
          </button>
        )}
        <button type="button" className="text-ask" onClick={() => toggle("forget")}>
          Remove
        </button>
      </div>
      {open === "rename" && (
        <div className="flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
          <Button
            className="shrink-0"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api.accountRename(account.address, name)
                setOpen(undefined)
              })
            }
          >
            Save
          </Button>
        </div>
      )}
      {open === "phrase" &&
        mnemonicId &&
        (phrase ? (
          <div className="flex flex-col gap-2">
            <Banner kind="warn">Anyone who sees these words controls this account.</Banner>
            <p className="rounded-xl bg-second p-3 font-mono text-xs">{phrase}</p>
          </div>
        ) : (
          <div className="flex gap-2">
            <Input
              type="password"
              placeholder="Wallet password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Button
              className="shrink-0"
              disabled={!password || busy}
              onClick={() =>
                run(async () => setPhrase(await api.mnemonicUnlock(mnemonicId, password)))
              }
            >
              Show
            </Button>
          </div>
        ))}
      {open === "export" && (
        <div className="flex flex-col gap-2">
          <p className="text-sub text-xs">
            Saves an encrypted backup that Silt Wallet 3.x and this wallet can import.
          </p>
          <Input
            type="password"
            placeholder="Wallet password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Input
            type="password"
            placeholder="New backup password (12+ characters)"
            value={backupPassword}
            onChange={(e) => setBackupPassword(e.target.value)}
          />
          <Button
            disabled={!password || backupPassword.length < 12 || busy}
            onClick={() =>
              run(async () => {
                const backup = await api.siltExportLegacy(account.address, password, backupPassword)
                const url = URL.createObjectURL(
                  new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" })
                )
                const a = document.createElement("a")
                a.href = url
                a.download = `silt-wallet-${account.address.slice(0, 8)}.json`
                a.click()
                URL.revokeObjectURL(url)
                setOpen(undefined)
              })
            }
          >
            Download backup
          </Button>
        </div>
      )}
      {open === "forget" && (
        <div className="flex flex-col gap-2">
          <Banner kind="warn">
            {account.type === "keypair"
              ? "This deletes the key from this wallet. Without your recovery phrase or backup you lose the account."
              : "This stops watching the address."}
          </Banner>
          <Button
            kind="danger"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api.accountForget(account.address)
              })
            }
          >
            Remove {account.name}
          </Button>
        </div>
      )}
      {error && <Banner kind="error">{error}</Banner>}
    </Card>
  )
}

export function Accounts() {
  const accounts = (useAccounts() ?? []).filter((a) => a.type !== "contact")
  const current = useCurrentAccount()
  const navigate = useNavigate()
  return (
    <Screen
      title="Accounts"
      back="/settings"
      actions={
        <Button className="h-8 px-3 text-xs" onClick={() => navigate("/accounts/add")}>
          Add
        </Button>
      }
    >
      {accounts.map((a) => (
        <AccountCard key={a.address} account={a} current={a.address === current?.address} />
      ))}
    </Screen>
  )
}

export function AccountAdd() {
  const [tab, setTab] = useState<"create" | "import" | "watch">("create")
  const navigate = useNavigate()
  const done = () => navigate("/accounts")
  return (
    <Screen title="Add account" back="/accounts">
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          ["create", "New"],
          ["import", "Import"],
          ["watch", "Watch"],
        ]}
      />
      {tab === "create" && <CreateAccount onDone={done} />}
      {tab === "import" && <ImportAccount onDone={done} />}
      {tab === "watch" && <WatchAddress onDone={done} />}
    </Screen>
  )
}
