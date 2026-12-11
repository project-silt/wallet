// SPDX-License-Identifier: GPL-3.0-or-later
// First-run setup, unlock, and the create/import/watch account flows (also used from Accounts).
import { loadSiltCore } from "@common/siltCore"
import type { SiltCurve } from "@talismn/keyring"
import { useEffect, useMemo, useState } from "react"
import { api } from "../../api"
import { Banner, Button, Card, errorText, Field, Input, Tabs } from "../ui"

function Brand({ subtitle }: { subtitle: string }) {
  return (
    <div className="mb-6 flex flex-col items-center gap-3 text-center">
      <img src="/silt.svg" alt="" className="h-14 w-14" />
      <h1 className="font-semibold text-xl">Silt Wallet</h1>
      <p className="max-w-xs text-sm text-sub">{subtitle}</p>
    </div>
  )
}

export function Unlock() {
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  return (
    <div className="flex flex-1 flex-col justify-center p-6">
      <Brand subtitle="Post-quantum wallet for Silt" />
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError(undefined)
          try {
            if (!(await api.authenticate(password))) setError("That password is not right.")
          } catch (err) {
            setError(errorText(err))
          } finally {
            setBusy(false)
          }
        }}
      >
        <Field label="Password" error={error}>
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
            placeholder="Your wallet password"
          />
        </Field>
        <Button type="submit" disabled={!password || busy}>
          {busy ? "Unlocking…" : "Unlock"}
        </Button>
      </form>
    </div>
  )
}

type Intent = "create" | "import" | "v1" | "watch"

export function Onboarding({ hasPassword, done }: { hasPassword: boolean; done: boolean }) {
  const [intent, setIntent] = useState<Intent>()
  const [passwordSet, setPasswordSet] = useState(hasPassword)
  const [finished, setFinished] = useState(done)

  if (finished)
    return (
      <div className="flex flex-col gap-4 p-6">
        <Brand subtitle="Your wallet is ready." />
        <Card className="flex flex-col gap-2 text-sm">
          <p>Open Silt Wallet from the browser toolbar, or use it full-screen.</p>
          <p className="text-sub">
            Pin it: click the puzzle icon in the toolbar, then the pin next to Silt Wallet.
          </p>
        </Card>
        <Button onClick={() => api.dashboardOpen("/")}>Open the wallet</Button>
      </div>
    )

  if (!intent)
    return (
      <div className="flex flex-col gap-3 p-6">
        <Brand subtitle="Hold SILT and subnet alpha, stake, nominate validators and trade on the order book. Every account signs with ML-DSA-65." />
        <Button onClick={() => setIntent("create")}>Create a new account</Button>
        <Button kind="secondary" onClick={() => setIntent("v1")}>
          I have Silt Wallet 3 or a Silt v1 account
        </Button>
        <Button kind="secondary" onClick={() => setIntent("import")}>
          I have a Silt v2 recovery phrase
        </Button>
        <Button kind="ghost" onClick={() => setIntent("watch")}>
          Watch an address
        </Button>
        <p className="mt-4 text-center text-[11px] text-sub">
          Free software under GPL-3.0, based on Talisman Wallet v3.7.1.
        </p>
      </div>
    )

  if (!passwordSet)
    return <PasswordStep onBack={() => setIntent(undefined)} onDone={() => setPasswordSet(true)} />

  const finish = () => setFinished(true)
  return (
    <div className="flex flex-col gap-3 p-6">
      {intent === "create" && <CreateAccount onDone={finish} />}
      {intent === "import" && <ImportAccount onDone={finish} />}
      {intent === "v1" && <ImportAccount v1 onDone={finish} />}
      {intent === "watch" && <WatchAddress onDone={finish} />}
      <Button kind="ghost" onClick={() => setIntent(undefined)}>
        Back
      </Button>
    </div>
  )
}

function PasswordStep({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const [pass, setPass] = useState("")
  const [confirm, setConfirm] = useState("")
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const problem =
    pass.length < 8
      ? "Use at least 8 characters."
      : confirm && pass !== confirm
        ? "The passwords don't match."
        : null
  return (
    <form
      className="flex flex-col gap-3 p-6"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          await api.onboardCreatePassword(pass, confirm)
          onDone()
        } catch (err) {
          setError(errorText(err))
        } finally {
          setBusy(false)
        }
      }}
    >
      <h1 className="font-semibold text-lg">Choose a password</h1>
      <p className="text-sm text-sub">
        It unlocks the wallet on this computer. It can't recover your account: your recovery phrase
        does that.
      </p>
      <Field label="Password" hint="At least 8 characters">
        <Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus />
      </Field>
      <Field label="Confirm password" error={confirm ? problem : error}>
        <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      <Button type="submit" disabled={!!problem || !confirm || busy}>
        {busy ? "Saving…" : "Continue"}
      </Button>
      <Button kind="ghost" onClick={onBack}>
        Back
      </Button>
    </form>
  )
}

/** Three random word positions the user must type back. */
const pickChecks = () => {
  const set = new Set<number>()
  const r = new Uint32Array(8)
  crypto.getRandomValues(r)
  for (const x of r) {
    set.add(x % 24)
    if (set.size === 3) break
  }
  return [...set].sort((a, b) => a - b)
}

export function CreateAccount({ onDone }: { onDone: () => void }) {
  const [words, setWords] = useState<string[]>()
  const [step, setStep] = useState<"show" | "verify" | "name">("show")
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [name, setName] = useState("My Silt account")
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const checks = useMemo(pickChecks, [])

  useEffect(() => {
    loadSiltCore().then(
      (core) => setWords(core.Keypair.generateMnemonic(24).split(" ")),
      (e) => setError(errorText(e))
    )
  }, [])

  if (!words) return error ? <Banner kind="error">{error}</Banner> : null

  if (step === "show")
    return (
      <div className="flex flex-col gap-3">
        <h1 className="font-semibold text-lg">Your recovery phrase</h1>
        <Banner kind="warn">
          Write these 24 words on paper, in order. Anyone with them controls the account. Silt can't
          recover them for you.
        </Banner>
        <ol
          className="grid grid-cols-3 gap-1.5 rounded-2xl border border-quiet bg-surface p-3 font-mono text-xs"
          data-testid="phrase"
        >
          {words.map((w, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: word position is the identity; a phrase can repeat a word
            <li key={`${i}-${w}`} className="rounded-lg bg-second px-2 py-1.5">
              <span className="mr-1 text-sub">{i + 1}.</span>
              {w}
            </li>
          ))}
        </ol>
        <Button onClick={() => setStep("verify")}>I wrote them down</Button>
      </div>
    )

  if (step === "verify") {
    const ok = checks.every((i) => answers[i]?.trim().toLowerCase() === words[i])
    return (
      <div className="flex flex-col gap-3">
        <h1 className="font-semibold text-lg">Check your phrase</h1>
        <p className="text-sm text-sub">Type the words at these positions.</p>
        {checks.map((i) => (
          <Field key={i} label={`Word ${i + 1}`}>
            <Input
              value={answers[i] ?? ""}
              onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })}
            />
          </Field>
        ))}
        <Button disabled={!ok} onClick={() => setStep("name")}>
          Continue
        </Button>
        <Button kind="ghost" onClick={() => setStep("show")}>
          Show the words again
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <h1 className="font-semibold text-lg">Name the account</h1>
      <Field label="Name">
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      {error && <Banner kind="error">{error}</Banner>}
      <Button
        disabled={!name.trim() || busy}
        onClick={async () => {
          setBusy(true)
          try {
            await api.siltAddAccount({
              source: "mnemonic",
              mnemonic: words.join(" "),
              name,
              curve: "silt-mldsa65",
            })
            onDone()
          } catch (e) {
            setError(errorText(e))
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? "Creating…" : "Create account"}
      </Button>
    </div>
  )
}

type ImportKind = "v2" | "legacy-phrase" | "legacy-file"

/** `v1`: the Silt Wallet 3 / Silt v1 path only (phrase or backup file), for the welcome screen. */
export function ImportAccount({ onDone, v1 = false }: { onDone: () => void; v1?: boolean }) {
  const [kind, setKind] = useState<ImportKind>(v1 ? "legacy-phrase" : "v2")
  const [phrase, setPhrase] = useState("")
  const [file, setFile] = useState<Record<string, unknown>>()
  const [filePassword, setFilePassword] = useState("")
  const [name, setName] = useState("")
  const [preview, setPreview] = useState<string>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const curve: SiltCurve = kind === "v2" ? "silt-mldsa65" : "silt-legacy-mldsa65"
  const request = () =>
    kind === "legacy-file"
      ? {
          source: "legacy-backup" as const,
          vault: file ?? {},
          backupPassword: filePassword,
          name: name || "Silt account",
          curve,
        }
      : { source: "mnemonic" as const, mnemonic: phrase, name: name || "Silt account", curve }

  // A preview belongs to the exact words or file checked: editing them clears it, so Import
  // always adds the address the user saw.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the inputs are the trigger
  useEffect(() => setPreview(undefined), [kind, phrase, file, filePassword])

  return (
    <div className="flex flex-col gap-3">
      <h1 className="font-semibold text-lg">
        {v1 ? "Bring your Silt Wallet 3 account" : "Import an account"}
      </h1>
      {v1 && (
        <Banner kind="info">
          Same address, same balance. Your Silt v1 account carries over to Silt v2 as it is: there
          is nothing to send or claim. Use the 24 words from Silt Wallet 3 or siltcli, or a backup
          file Silt Wallet 3 exported.
        </Banner>
      )}
      <Tabs<ImportKind>
        value={kind}
        onChange={setKind}
        options={
          v1
            ? [
                ["legacy-phrase", "Recovery phrase"],
                ["legacy-file", "Backup file"],
              ]
            : [
                ["v2", "Silt v2 phrase"],
                ["legacy-phrase", "Silt v1 phrase"],
                ["legacy-file", "3.x backup file"],
              ]
        }
      />
      <p className="text-sub text-xs">
        {kind === "v2" && "24 words from Silt Wallet v2 or siltcli v2."}
        {kind === "legacy-phrase" &&
          "24 words from Silt Wallet 3.x or the v1 siltcli. Your account keeps its address on Silt v2."}
        {kind === "legacy-file" && "The encrypted .json backup that Silt Wallet 3.x exported."}
      </p>
      {kind === "legacy-file" ? (
        <>
          <Field
            label="Backup file"
            error={file === null ? "That file is not a Silt Wallet backup." : undefined}
          >
            <input
              type="file"
              accept="application/json,.json"
              className="text-sub text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-second file:px-3 file:py-2 file:text-text"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (!f) return
                try {
                  const json = JSON.parse(await f.text())
                  setFile(json?.type === "silt-wallet" ? json : undefined)
                  if (json?.type !== "silt-wallet")
                    setError("That file is not a Silt Wallet backup.")
                  else setError(undefined)
                } catch {
                  setError("That file is not a Silt Wallet backup.")
                }
              }}
            />
          </Field>
          <Field label="Backup password">
            <Input
              type="password"
              value={filePassword}
              onChange={(e) => setFilePassword(e.target.value)}
            />
          </Field>
        </>
      ) : (
        <>
          <Banner kind="warn">
            If you've used this phrase on any other chain (Bittensor, Polkadot, an exchange), create
            a new one for Silt instead.
          </Banner>
          <Field label="Recovery phrase">
            <textarea
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              rows={4}
              spellCheck={false}
              className="w-full rounded-xl border border-line bg-second p-3 font-mono text-text text-xs outline-none focus:border-accent"
              placeholder="24 words separated by spaces"
            />
          </Field>
        </>
      )}
      <Field label="Name">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Silt account" />
      </Field>
      {preview && (
        <Banner kind="info">
          Address: <span className="break-all font-mono">{preview}</span>
          {kind !== "v2" && (
            <span className="mt-1 block">
              This is the same address you had on Silt v1. Silt v2 carried its balance over at block
              400,000, and this wallet signs for it with your v1 key.
            </span>
          )}
        </Banner>
      )}
      {error && <Banner kind="error">{error}</Banner>}
      {!preview ? (
        <Button
          disabled={busy || (kind === "legacy-file" ? !file || !filePassword : !phrase.trim())}
          onClick={async () => {
            setBusy(true)
            setError(undefined)
            try {
              setPreview((await api.siltPreviewAccount(request())).address)
            } catch (e) {
              setError(errorText(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? "Checking…" : "Check"}
        </Button>
      ) : (
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await api.siltAddAccount(request())
              onDone()
            } catch (e) {
              setError(errorText(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? "Importing…" : "Import this account"}
        </Button>
      )}
    </div>
  )
}

export function WatchAddress({ onDone }: { onDone: () => void }) {
  const [address, setAddress] = useState("")
  const [name, setName] = useState("")
  const [error, setError] = useState<string>()
  return (
    <div className="flex flex-col gap-3">
      <h1 className="font-semibold text-lg">Watch an address</h1>
      <p className="text-sm text-sub">
        See an account's balances without its key. You can't sign for it.
      </p>
      <Field label="Silt address">
        <Input
          value={address}
          onChange={(e) => setAddress(e.target.value.trim())}
          placeholder="5…"
          className="font-mono"
        />
      </Field>
      <Field label="Name">
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      {error && <Banner kind="error">{error}</Banner>}
      <Button
        disabled={!address || !name.trim()}
        onClick={async () => {
          try {
            const core = await loadSiltCore()
            core.ss58Decode(address)
            await api.accountAddExternal({ type: "watch-only", address, name })
            onDone()
          } catch (e) {
            setError(
              /ss58|decode|checksum|base58/i.test(errorText(e))
                ? "That is not a Silt address."
                : errorText(e)
            )
          }
        }}
      >
        Watch
      </Button>
    </div>
  )
}
