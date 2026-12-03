import { generateMnemonic } from "@talismn/crypto"
import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { Mnemonic } from "@ui/domains/Mnemonic/Mnemonic"
import { type FormEvent, useEffect, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { OnboardDialog } from "../components/OnboardDialog"
import { useOnboard } from "../context"
import { OnboardLayout } from "../OnboardLayout"

type Mode = "choose" | "create" | "verify" | "restore" | "bittensor" | "backup"

function AccountForm() {
  const [params] = useSearchParams()
  const { setOnboarded } = useOnboard()
  const [mode, setMode] = useState<Mode>("choose")
  const [name, setName] = useState("Silt account")
  const [words, setWords] = useState("")
  const [path, setPath] = useState("")
  const [passphrase, setPassphrase] = useState("")
  const [file, setFile] = useState<File>()
  const [backupPassword, setBackupPassword] = useState("")
  const [revealed, setRevealed] = useState(false)
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [existing, setExisting] = useState(false)

  useEffect(
    () =>
      api.accountsSubscribe((accounts) =>
        setExisting(
          accounts.some(
            (a) =>
              a.type === "keypair" && (a.curve === "silt-ml-dsa-65" || a.curve === "silt-sr25519")
          )
        )
      ),
    []
  )
  const enter = (next: Mode) => {
    setWords(next === "create" ? generateMnemonic(24) : "")
    setIndex(crypto.getRandomValues(new Uint32Array(1))[0] % 24)
    setAnswer("")
    setPath("")
    setPassphrase("")
    setFile(undefined)
    setBackupPassword("")
    setError("")
    setRevealed(false)
    setMode(next)
  }
  const complete = () => {
    if (params.get("add") === "1") location.href = "dashboard.html#/portfolio"
    else setOnboarded()
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setError("")
    setBusy(true)
    try {
      if (mode === "verify" && answer.trim().toLowerCase() !== words.split(" ")[index])
        throw new Error("That word does not match. Check your written recovery phrase.")
      if (mode === "backup") {
        if (!file || file.size > 32768)
          throw new Error("Choose an encrypted Silt wallet JSON file under 32 KB.")
        const vault = JSON.parse(await file.text())
        await api.siltAddAccount({
          source: "backup",
          name,
          scheme: vault.version === 2 ? "sr25519" : "ml-dsa-65",
          vault,
          backupPassword,
        })
      } else {
        await api.siltAddAccount({
          source: "mnemonic",
          name,
          scheme: mode === "bittensor" ? "sr25519" : "ml-dsa-65",
          mnemonic: words,
          ...(mode === "bittensor" ? { path, phrasePassword: passphrase } : {}),
        })
      }
      setWords("")
      setAnswer("")
      setPassphrase("")
      setBackupPassword("")
      complete()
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
    bittensor: "Use a Bittensor account",
    backup: "Import an encrypted Silt backup",
  }[mode]
  return (
    <OnboardDialog title={title}>
      {mode === "choose" ? (
        <div className="flex flex-col gap-8">
          <p>We recommend a new Silt account. It uses quantum-resistant ML-DSA-65 signatures.</p>
          <Button primary data-testid="silt-create-account" onClick={() => enter("create")}>
            Create a new account
          </Button>
          <Button data-testid="silt-restore-pq" onClick={() => enter("restore")}>
            Restore Silt recovery phrase
          </Button>
          <Button data-testid="silt-restore-sr25519" onClick={() => enter("bittensor")}>
            Use my Bittensor account (classical sr25519)
          </Button>
          <Button data-testid="silt-restore-file" onClick={() => enter("backup")}>
            Import encrypted Silt backup
          </Button>
          {params.get("add") === "1" && (
            <Button
              data-testid="silt-watch-account"
              onClick={() => {
                location.href = "dashboard.html#/accounts/add/watched?platform=polkadot&silt=watch"
              }}
            >
              Watch a Silt address
            </Button>
          )}
          {existing && params.get("add") !== "1" && (
            <Button onClick={complete}>Continue with saved account</Button>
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
          <label>
            Account name
            <FormFieldInputText
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={80}
            />
          </label>
          {mode === "bittensor" && (
            <p>
              Importing keeps your classical Bittensor signing key (sr25519). For quantum-resistant
              signing, choose <strong>Create a new account</strong>.
            </p>
          )}
          {mode === "verify" && (
            <label>
              Enter word <strong data-testid="silt-verify-index">{index + 1}</strong> from your
              backup
              <FormFieldInputText
                data-testid="silt-verify-word"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                required
                spellCheck={false}
                autoCapitalize="none"
              />
            </label>
          )}
          {(mode === "restore" || mode === "bittensor") && (
            <label>
              {mode === "restore" ? "24-word Silt recovery phrase" : "Bittensor recovery phrase"}
              <textarea
                className="w-full rounded bg-field p-8 text-body"
                data-testid="silt-import-phrase"
                required
                spellCheck={false}
                autoCapitalize="none"
                value={words}
                onChange={(e) => setWords(e.target.value)}
              />
            </label>
          )}
          {mode === "bittensor" && (
            <>
              <p>
                Your Silt receiving address and linked Bittensor
                address will be shown separately. Keep any derivation path and phrase passphrase
                with your recovery instructions.
              </p>
              <label>
                Derivation path (optional)
                <FormFieldInputText
                  value={path}
                  onChange={(e) => setPath(e.target.value)}
                  spellCheck={false}
                  placeholder="//Account"
                />
              </label>
              <label>
                Recovery phrase passphrase (optional)
                <FormFieldInputText
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                />
              </label>
            </>
          )}
          {mode === "backup" && (
            <>
              <p>Restoring a backup preserves its address and signing method.</p>
              <label>
                Encrypted Silt wallet file
                <input
                  className="block"
                  type="file"
                  accept=".json,application/json"
                  required
                  onChange={(e) => setFile(e.target.files?.[0])}
                />
              </label>
              <label>
                Original backup password
                <FormFieldInputText
                  type="password"
                  required
                  value={backupPassword}
                  onChange={(e) => setBackupPassword(e.target.value)}
                />
              </label>
            </>
          )}
          {error && (
            <p role="alert" className="text-alert-warn">
              {error}
            </p>
          )}
          <Button
            primary
            processing={busy}
            disabled={busy}
            data-testid="silt-save-account"
            type="submit"
          >
            {mode === "verify" ? "Create account" : "Restore account"}
          </Button>
          <Button type="button" disabled={busy} onClick={() => enter("choose")}>
            Back
          </Button>
        </form>
      )}
    </OnboardDialog>
  )
}

export function SiltAccountPage() {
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
    <OnboardLayout className="min-h-150 min-w-150">
      {loggedIn === true ? (
        <AccountForm />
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
