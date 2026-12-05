import type { Account } from "@core/domains/keyring/exports"
import { generateMnemonic } from "@talismn/crypto"
import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { Mnemonic } from "@ui/domains/Mnemonic/Mnemonic"
import { idFor } from "@ui/domains/Silt/ledger.js"
import { isSiltAccount } from "@ui/domains/Silt/selection"
import { type FormEvent, useEffect, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { OnboardDialog } from "../components/OnboardDialog"
import { useOnboard } from "../context"
import { OnboardLayout } from "../OnboardLayout"

type Mode = "choose" | "create" | "verify" | "restore" | "backup" | "watch"
type Backup = { type: "silt-wallet"; version: number }

export function SiltAccountForm({ onOnboarded }: { onOnboarded?: () => void }) {
  const onboarding = !!onOnboarded
  const [params] = useSearchParams()
  const [mode, setMode] = useState<Mode>("choose")
  const [name, setName] = useState("Silt account")
  const [nameEdited, setNameEdited] = useState(false)
  const [words, setWords] = useState("")
  const [address, setAddress] = useState("")
  const [file, setFile] = useState<File>()
  const [parsed, setParsed] = useState<{ file: File; vault: Backup }>()
  const fileInput = useRef<HTMLInputElement>(null)
  const [backupPassword, setBackupPassword] = useState("")
  const [revealed, setRevealed] = useState(false)
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [includeInPortfolio, setIncludeInPortfolio] = useState(true)
  const [accounts, setAccounts] = useState<Account[]>([])
  const watchedMatch = mode === "watch" && accounts.find((account) => account.address === address.trim())

  useEffect(
    () =>
      api.accountsSubscribe((accounts) => setAccounts(accounts.filter(isSiltAccount))),
    []
  )
  useEffect(() => {
    if (!file) return
    if (!file.size || file.size > 32768) {
      setError("Choose an encrypted Silt Wallet JSON backup up to 32 KiB.")
      return
    }
    let current = true
    void file.text().then((raw) => {
      const vault = JSON.parse(raw)
      if (vault?.type !== "silt-wallet" || typeof vault.version !== "number") throw new Error()
      if (!current) return
      if (vault.version === 2) {
        setError("Historical sr25519 backup. Keep this file for its original network.")
      } else if (vault.version !== 1) {
        setError("Unsupported Silt Wallet backup version.")
      } else if (typeof vault.address !== "string" || typeof vault.account !== "string" ||
        typeof vault.kdf?.salt !== "string" || typeof vault.cipher?.data !== "string") {
        setError("This file is missing encrypted Silt Wallet backup data.")
      } else {
        setParsed({ file, vault })
      }
    }).catch(() => {
      if (current) setError("Choose an encrypted JSON backup exported from Silt Wallet.")
    })
    return () => { current = false }
  }, [file])
  const enter = (next: Mode) => {
    setWords(next === "create" ? generateMnemonic(24) : "")
    if (next === "create") setIndex(crypto.getRandomValues(new Uint32Array(1))[0] % 24)
    setAnswer("")
    setAddress("")
    setIncludeInPortfolio(onboarding && params.get("add") !== "1")
    setName(next === "watch" ? "Watched account" : "Silt account")
    setNameEdited(false)
    setParsed(undefined)
    setFile(undefined)
    setBackupPassword("")
    setError("")
    setRevealed(false)
    setMode(next)
  }
  const complete = (savedAddress?: string) => {
    if ((!onboarding || params.get("add") === "1") && savedAddress)
      location.href = "dashboard.html#/portfolio?" + new URLSearchParams({ account: savedAddress })
    else onOnboarded?.()
  }
  const watchAddress = () => enter("watch")
  const goBack = () => {
    if (mode !== "verify") return enter("choose")
    setAnswer("")
    setError("")
    setRevealed(false)
    setMode("create")
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (watchedMatch) return complete(watchedMatch.address)
    setError("")
    setBusy(true)
    try {
      if (mode === "verify" && answer.trim().toLowerCase() !== words.split(" ")[index])
        throw new Error("That word does not match. Check your written recovery phrase.")
      let savedAddress: string
      if (mode === "watch") {
        const publicAddress = address.trim()
        try {
          idFor(publicAddress)
        } catch {
          throw new Error("Enter a valid Silt receiving address starting with 5.")
        }
        const [added] = await api.accountAddExternal([
          { type: "watch-only", silt: true, address: publicAddress, name: name.trim(), isPortfolio: includeInPortfolio },
        ])
        savedAddress = added
      } else if (mode === "backup") {
        if (!parsed || file !== parsed.file || !backupPassword)
          throw new Error("Choose an encrypted backup and enter its backup password.")
        savedAddress = await api.siltAddAccount({
          source: "backup",
          name,
          keepWatchedName: !nameEdited,
          scheme: "ml-dsa-65",
          vault: parsed.vault,
          backupPassword,
        })
      } else {
        savedAddress = await api.siltAddAccount({
          source: "mnemonic",
          name,
          keepWatchedName: mode === "restore" && !nameEdited,
          scheme: "ml-dsa-65",
          mnemonic: words,
        })
      }
      setWords("")
      setAnswer("")

      setBackupPassword("")
      complete(savedAddress)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this account.")
    } finally {
      setBusy(false)
    }
  }
  const title = {
    choose: "Your Silt account",
    create: "Back up your recovery phrase",
    verify: "Verify your backup",
    restore: "Restore a Silt account",
    backup: "Import an encrypted Silt backup",
    watch: "Watch a Silt address",
  }[mode]
  return (
    <OnboardDialog title={title} className="max-w-full">
      {mode === "choose" ? (
        <div className="flex flex-col gap-8">
          {onboarding && <p>Silt accounts use quantum-resistant ML-DSA-65 signatures.</p>}
          <Button primary data-testid="silt-create-account" onClick={() => enter("create")}>
            Create a Silt account
          </Button>
          <Button data-testid="silt-restore-pq" onClick={() => enter("restore")}>
            Restore a recovery phrase
          </Button>
          <Button data-testid="silt-restore-file" onClick={() => enter("backup")}>
            Import encrypted Silt backup
          </Button>
          <Button
            id="silt-watch-add"
            data-testid="silt-watch-account"
            onClick={watchAddress}
          >
            Watch a Silt address
          </Button>
          {accounts.length > 0 && onboarding && params.get("add") !== "1" && (
            <Button onClick={() => complete()}>Continue with saved account</Button>
          )}
        </div>
      ) : mode === "create" ? (
        <div className="flex flex-col gap-8">
          <p>
            Write down these 24 words in order. They restore this account on another device. Anyone
            with the words can spend its funds.
          </p>
          <div data-testid="silt-recovery-words">
            <Mnemonic mnemonic={words} onReveal={() => setRevealed(true)} />
          </div>
          <Button
            primary
            disabled={!revealed}
            data-testid="silt-verify-backup"
            onClick={() => setMode("verify")}
          >
            I saved my recovery phrase
          </Button>
          <Button onClick={() => enter("choose")}>Back</Button>
        </div>
      ) : (
        <form className="flex flex-col gap-8" onSubmit={submit} autoComplete="off">
          {mode === "watch" && (
            <p>Use a public address to follow its balance and rewards. Its signing key stays with its owner.</p>
          )}
          <label>
            Account name
            <FormFieldInputText
              id={mode === "watch" ? "silt-watch-name" : undefined}
              value={name}
              disabled={busy || Boolean(watchedMatch)}
              onChange={(e) => { setName(e.target.value); setNameEdited(true) }}
              required
              maxLength={80}
            />
          </label>
          {mode === "watch" && (
            <label>
              Public receiving address
              <FormFieldInputText
                id="silt-watch-address"
                value={address}
                disabled={busy}
                placeholder="5…"
                required
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby={watchedMatch ? "silt-watch-match" : error ? "silt-account-error" : undefined}
                onChange={(e) => { setAddress(e.target.value); setError("") }}
              />
            </label>
          )}
          {watchedMatch && (
            <p id="silt-watch-match" role="status" className="wrap-anywhere">
              You already have this address in your wallet as {watchedMatch.name}.
            </p>
          )}
          {mode === "watch" && !watchedMatch && (!onboarding || params.get("add") === "1") && (
            <label className="flex items-center gap-3">
              <input type="checkbox" checked={includeInPortfolio} onChange={(event) => setIncludeInPortfolio(event.target.checked)} />
              Include this balance in my portfolio total
            </label>
          )}
          {mode === "verify" && (
            <label>
              Enter word <strong data-testid="silt-verify-index">{index + 1}</strong> from your
              backup
              <FormFieldInputText
                data-testid="silt-verify-word"
                value={answer}
                disabled={busy}
                onChange={(e) => { setAnswer(e.target.value); setError("") }}
                required
                spellCheck={false}
                autoCapitalize="none"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "silt-account-error" : undefined}
              />
            </label>
          )}
          {mode === "restore" && (
            <label>
              24-word Silt ML-DSA-65 recovery phrase
              <textarea
                className="w-full rounded bg-field p-8 text-body"
                data-testid="silt-import-phrase"
                required
                spellCheck={false}
                autoCapitalize="none"
                value={words}
                disabled={busy}
                onChange={(e) => {
                  setWords(e.target.value)
                  setError("")
                }}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "silt-account-error" : undefined}
              />
            </label>
          )}
          {mode === "backup" && (
            <>
              <p id="silt-backup-file-help">
                Choose the encrypted JSON file you exported from Silt Wallet.
                {" "}Created your account in siltcli?{" "}
                <button type="button" disabled={busy} onClick={watchAddress}
                  className="text-body underline underline-offset-2 focus-visible:outline">
                  Watch a Silt address
                </button>{" "}
                with just its public receiving address.
              </p>
              <div className="flex flex-col items-start gap-3">
                <input
                  hidden
                  ref={fileInput}
                  type="file"
                  accept=".json,application/json"
                  data-testid="silt-import-file"
                  onChange={(e) => {
                    const selected = e.target.files?.[0]
                    if (!selected) return
                    setError("")
                    setParsed(undefined)
                    setBackupPassword("")
                    setFile(selected)
                    e.target.value = ""
                  }}
                />
                <Button type="button" disabled={busy} onClick={() => fileInput.current?.click()}
                  aria-describedby="silt-backup-file-help silt-backup-filename">
                  {file ? "Change backup file" : "Choose backup file"}
                </Button>
                <span id="silt-backup-filename" role="status" className="break-all text-sm text-body-secondary">
                  {file ? file.name : "No file selected"}
                </span>
              </div>
              <label>
                Backup password
                <FormFieldInputText
                  data-testid="silt-backup-password"
                  aria-describedby={parsed && error ? "silt-backup-password-help silt-account-error" : "silt-backup-password-help"}
                  type="password"
                  required
                  value={backupPassword}
                  disabled={busy}
                  onChange={(e) => {
                    setBackupPassword(e.target.value)
                    if (parsed) setError("")
                  }}
                />
              </label>
              <p id="silt-backup-password-help" className="text-sm text-body-secondary">
                Enter the password you chose when you exported this backup.
              </p>
            </>
          )}
          {error && (
            <p id="silt-account-error" role="alert" className="text-alert-warn">
              {error}
            </p>
          )}
          {watchedMatch ? (
            <Button primary type="submit">Open saved account</Button>
          ) : (
            <Button
              primary
              processing={busy}
              disabled={busy || !name.trim() || (mode === "watch" && !address.trim()) ||
                (mode === "verify" && !answer.trim()) || (mode === "restore" && !words.trim()) ||
                (mode === "backup" && (!parsed || file !== parsed.file || !backupPassword))}
              id={mode === "watch" ? "silt-watch-save" : undefined}
              data-testid="silt-save-account"
              type="submit"
            >
              {mode === "watch" ? "Watch address" : mode === "verify" ? "Create account" : "Restore account"}
            </Button>
          )}
          <Button type="button" disabled={busy} onClick={goBack}>
            Back
          </Button>
        </form>
      )}
    </OnboardDialog>
  )
}

export function SiltAccountPage() {
  const { setOnboarded } = useOnboard()
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null)
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  useEffect(
    () =>
      api.authStatusSubscribe((value) =>
        setLoggedIn(value === "UNKNOWN" ? null : value === "TRUE")
      ),
    []
  )
  return (
    <OnboardLayout>
      {loggedIn === true ? (
        <SiltAccountForm onOnboarded={setOnboarded} />
      ) : loggedIn === false ? (
        <OnboardDialog title="Unlock Silt Wallet">
          <form
            className="flex flex-col gap-8"
            onSubmit={async (e) => {
              e.preventDefault()
              const input = password
              setPassword("")
              try {
                if (!(await api.authenticate(input))) throw new Error("Incorrect password.")
                setError("")
              } catch {
                setError("Could not unlock this wallet. Check the password.")
              }
            }}
          >
            <label>
              Wallet password
              <FormFieldInputText
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <Button primary type="submit">
              Unlock
            </Button>
          </form>
        </OnboardDialog>
      ) : null}
    </OnboardLayout>
  )
}
