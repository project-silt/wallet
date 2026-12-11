// SPDX-License-Identifier: GPL-3.0-or-later
// Small building blocks for Silt Wallet screens.
import type { Account } from "@talismn/keyring"
import { useQueryClient } from "@tanstack/react-query"
import qrcode from "qrcode-generator"
import { type ReactNode, useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import type { TxOutcome } from "./chain/client"
import { type DescribeContext, describeCall } from "./chain/describe"
import type { SiltCall } from "./chain/tx"
import { feeShortfall } from "./chain/tx"
import { formatAmount } from "./chain/units"
import {
  useAccounts,
  useBalance,
  useClient,
  useConnection,
  useLegacySigning,
  useMarketRules,
  useNetwork,
  useRegistrationCost,
  useStakingChain,
  useSubnets,
} from "./hooks"
import { type Review, review, signAndSubmit } from "./submit"

export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ")

export function Button({
  children,
  kind = "primary",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: "primary" | "secondary" | "ghost" | "danger"
}) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 font-semibold text-sm transition disabled:cursor-not-allowed disabled:opacity-40",
        kind === "primary" && "bg-accent text-on-accent hover:brightness-110",
        kind === "secondary" && "border border-line bg-second text-text hover:border-accent",
        kind === "ghost" && "text-sub hover:text-text",
        kind === "danger" && "bg-ask text-[#341b21] hover:brightness-110",
        className
      )}
    >
      {children}
    </button>
  )
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string
  hint?: ReactNode
  error?: string | null
  children: ReactNode
}) {
  // Hints sit outside the <label> so the control's accessible name is just the label.
  return (
    <div className="flex flex-col gap-1.5">
      {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as children */}
      <label className="flex flex-col gap-1.5">
        <span className="font-medium text-sub text-xs">{label}</span>
        {children}
      </label>
      {error ? (
        <span className="text-ask text-xs">{error}</span>
      ) : hint ? (
        <span className="text-sub text-xs">{hint}</span>
      ) : null}
    </div>
  )
}

export const inputClass =
  "h-11 w-full rounded-xl border border-line bg-second px-3 text-sm text-text outline-none placeholder:text-sub/60 focus:border-accent"

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cx(inputClass, props.className)}
      spellCheck={false}
      autoComplete="off"
    />
  )
}

export function Select({ children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={cx(inputClass, "appearance-none pr-8", props.className)}>
      {children}
    </select>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx("rounded-2xl border border-quiet bg-surface p-4", className)}>
      {children}
    </div>
  )
}

export function Banner({
  kind = "info",
  children,
}: {
  kind?: "info" | "warn" | "error" | "ok"
  children: ReactNode
}) {
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={cx(
        "rounded-xl px-3 py-2.5 text-xs leading-relaxed",
        kind === "info" && "bg-mint text-text",
        kind === "warn" && "bg-warn-fill text-warn",
        kind === "error" && "bg-[#3a1f25] text-ask",
        kind === "ok" && "bg-mint text-bid"
      )}
    >
      {children}
    </div>
  )
}

export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <span className="shrink-0 text-sub">{label}</span>
      <span className="min-w-0 break-words text-right">{children}</span>
    </div>
  )
}

export function Tabs<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: [T, string][]
  onChange: (v: T) => void
}) {
  return (
    <div className="flex rounded-xl bg-second p-1" role="tablist">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={value === v}
          onClick={() => onChange(v)}
          className={cx(
            "h-8 flex-1 rounded-lg font-semibold text-xs",
            value === v ? "bg-raised text-text shadow" : "text-sub hover:text-text"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export const shorten = (address: string, n = 6) =>
  address.length > 2 * n + 1 ? `${address.slice(0, n)}…${address.slice(-n)}` : address

export function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="font-semibold text-accent text-xs hover:underline"
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        setDone(true)
        setTimeout(() => setDone(false), 1500)
      }}
    >
      {done ? "Copied" : label}
    </button>
  )
}

export function Identicon({ address, size = 32 }: { address: string; size?: number }) {
  // Deterministic stripes from the address, echoing the Silt mark. No third-party avatar service.
  const colors = useMemo(() => {
    let h = 0
    for (const c of address) h = (h * 31 + c.charCodeAt(0)) >>> 0
    return [0, 1, 2].map((i) => `hsl(${(h >> (i * 7)) % 360} 45% ${50 + i * 8}%)`)
  }, [address])
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0 rounded-lg">
      <rect width="32" height="32" fill={colors[0]} />
      <path d="M5 9h9l5-3h8v5h-8l-5 3H5z" fill={colors[1]} />
      <path d="M5 19h9l5-3h8v5h-8l-5 3H5z" fill={colors[2]} />
    </svg>
  )
}

export function QrCode({ text, size = 176 }: { text: string; size?: number }) {
  const svg = useMemo(() => {
    const qr = qrcode(0, "M")
    qr.addData(text)
    qr.make()
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })
  }, [text])
  return (
    <div
      className="rounded-xl bg-white p-2"
      style={{ width: size, height: size }}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG generated locally from the address
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

export function Screen({
  title,
  back,
  children,
  actions,
}: {
  title: string
  back?: string | true
  children: ReactNode
  actions?: ReactNode
}) {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 px-4">
        {back && (
          <button
            type="button"
            aria-label="Back"
            className="-ml-1 rounded-lg px-2 py-1 text-lg text-sub hover:text-text"
            onClick={() => (back === true ? navigate(-1) : navigate(back))}
          >
            ←
          </button>
        )}
        <h1 className="flex-1 truncate font-semibold text-base">{title}</h1>
        {actions}
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">{children}</div>
    </div>
  )
}

export function Amount({ grains, unit, hide }: { grains: bigint; unit: string; hide?: boolean }) {
  return (
    <span className="tabular-nums">
      {hide ? "•••" : formatAmount(grains)} <span className="text-sub">{unit}</span>
    </span>
  )
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Explorer link for a transaction or account (siltapp.io). */
export function ExplorerLink({ path, children }: { path: string; children: ReactNode }) {
  const network = useNetwork()
  if (!network?.explorer) return <>{children}</>
  return (
    <a
      className="text-accent hover:underline"
      href={`${network.explorer}/#${path}`}
      target="_blank"
      rel="noreferrer"
    >
      {children}
    </a>
  )
}

/** Names and tickers the plain-word preview uses. */
export function useDescribeContext(): DescribeContext {
  const subnets = useSubnets()
  const accounts = useAccounts()
  const rules = useMarketRules()
  const chain = useStakingChain()
  const burn = useRegistrationCost()
  return useMemo(() => {
    const symbols = new Map(subnets.data?.map((s) => [s.netuid, s.symbol]))
    const names = new Map(accounts?.map((a) => [a.address, a.name ?? ""]))
    return {
      symbol: (n: number) => {
        return symbols.get(n) ?? `SN${n}`
      },
      nameOf: (a: string) => names.get(a) || undefined,
      offerDeposit: rules.data?.offerDeposit,
      bondingDuration: chain.data?.bondingDuration,
      registrationBurn: burn.data,
    }
  }, [subnets.data, accounts, rules.data, chain.data, burn.data])
}

export type ActionDraft = {
  call: SiltCall
  /** fallback title only; the review shows the wallet's decoding of the call bytes (D7) */
  summary: string
  /** @deprecated not shown: the review describes the decoded call instead */
  lines?: [string, ReactNode][]
  spendSilt?: bigint
  /**
   * The `silt_…` receiving address the user typed, shown beside the decoded SS58 account the
   * call pays (D3). The wallet's own input, never a site's.
   */
  receiving?: string
  /** A caution from the wallet itself, shown above the details (for example W-M3). */
  warning?: string
}

/**
 * Shows what will be signed, the SILT fee and whether the account can pay, then signs and
 * submits on confirm. Fees are paid in SILT only.
 */
export function ReviewPanel({
  account,
  draft,
  onClose,
  onDone,
  onSubmitted,
  onCancel,
  onSendFailed,
}: {
  account: Account
  draft: ActionDraft
  onClose: () => void
  onDone?: (o: TxOutcome) => void
  /** the node accepted the signed transaction into its pool */
  onSubmitted?: (hash: `0x${string}`) => void
  /** the user closed the review without signing, and why it couldn't go on if it couldn't */
  onCancel?: (why: "rejected" | "insufficient-fee" | "cannot-sign" | "unknown-call") => void
  /** sending failed; `sent` is true when the node had already accepted it */
  onSendFailed?: (message: string, sent: boolean) => void
}) {
  const { data: client } = useClient()
  const { data: balance } = useBalance(account.address)
  const [prepared, setPrepared] = useState<Review>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<TxOutcome>()

  useEffect(() => {
    if (!client) return
    review(client, account, draft.call, draft.summary).then(setPrepared, (e) =>
      setError(errorText(e))
    )
  }, [client, account, draft])

  const isLegacy = account.type === "keypair" && account.curve === "silt-legacy-mldsa65"
  const legacy = useLegacySigning(account.address, isLegacy)
  const cannotSign =
    account.type !== "keypair"
      ? "This address is watch-only. Add the account's recovery phrase to sign."
      : isLegacy && legacy.data === "disabled"
        ? "This network doesn't accept Silt v1 account signatures (HashedAccounts is off). Check that you're connected to Silt v2."
        : isLegacy && legacy.data === "not-migrated"
          ? "This Silt v1 account wasn't carried over to Silt v2, so its v1 key can't sign here. Only accounts that held SILT, a pending mining reward or a bond at block 400,000 were carried over."
          : null
  const ctx = useDescribeContext()
  const described = useMemo(
    () =>
      prepared ? describeCall(prepared.decoded, { ...ctx, signer: account.address }) : undefined,
    [prepared, ctx, account.address]
  )
  const spend =
    described && described.spendSilt > (draft.spendSilt ?? 0n)
      ? described.spendSilt
      : (draft.spendSilt ?? 0n)
  const short = prepared && balance ? feeShortfall(balance.free, prepared.tx.fee, spend) : 0n

  if (outcome)
    return (
      <Card className="flex flex-col gap-3">
        <Banner kind={outcome.ok ? "ok" : "error"}>
          {outcome.ok
            ? "Done. The transaction is in a block."
            : `The chain rejected it: ${outcome.error}`}
        </Banner>
        <Row label="Block">#{outcome.blockNumber.toLocaleString()}</Row>
        {outcome.fee !== undefined && (
          <Row label="Fee paid">
            <Amount grains={outcome.fee} unit="SILT" />
          </Row>
        )}
        <Row label="Transaction">
          <ExplorerLink path={`search/${outcome.hash}`}>{shorten(outcome.hash, 8)}</ExplorerLink>
        </Row>
        <Button onClick={onClose}>Close</Button>
      </Card>
    )

  return (
    <Card className="flex flex-col gap-2">
      <h2 className="font-semibold text-sm">{described ? described.title : "Review"}</h2>
      {draft.warning && <Banner kind="warn">{draft.warning}</Banner>}
      {described ? (
        described.lines.map(([k, v]) => (
          <Row key={`${k}|${v}`} label={k}>
            <span className="text-right [overflow-wrap:anywhere]">{v}</span>
          </Row>
        ))
      ) : !error ? (
        <Spinner />
      ) : null}
      {draft.receiving && (
        <Row label="Receiving address">
          <span className="text-right font-mono text-xs [overflow-wrap:anywhere]">
            {draft.receiving}
          </span>
        </Row>
      )}
      <Row label="From">{account.name}</Row>
      <Row label="Network fee">
        {prepared ? (
          <>
            up to <Amount grains={prepared.tx.fee} unit="SILT" />
          </>
        ) : (
          "…"
        )}
      </Row>
      {described?.notes.map((n) => (
        <p key={n} className="text-[11px] text-sub leading-snug">
          {n}
        </p>
      ))}
      {described && !described.known && <Banner kind="error">{described.notes[0]}</Banner>}
      {short > 0n && (
        <Banner kind="warn">
          Not enough SILT. Fees are paid in SILT only. Add at least {formatAmount(short)} SILT to
          this account.
        </Banner>
      )}
      {cannotSign && <Banner kind="warn">{cannotSign}</Banner>}
      {error && <Banner kind="error">{error}</Banner>}
      <div className="mt-1 grid grid-cols-2 gap-2">
        <Button
          kind="secondary"
          disabled={busy}
          onClick={() => {
            onCancel?.(
              described && !described.known
                ? "unknown-call"
                : short > 0n
                  ? "insufficient-fee"
                  : cannotSign
                    ? "cannot-sign"
                    : "rejected"
            )
            onClose()
          }}
        >
          Cancel
        </Button>
        <Button
          disabled={!prepared || !described?.known || busy || !!cannotSign || short > 0n}
          onClick={async () => {
            if (!client || !prepared) return
            setBusy(true)
            setError(undefined)
            let sent = false
            try {
              const o = await signAndSubmit(
                client,
                account,
                { ...prepared, summary: described?.title ?? prepared.summary },
                {
                  onSubmitted: (hash) => {
                    sent = true
                    onSubmitted?.(hash)
                  },
                }
              )
              setOutcome(o)
              onDone?.(o)
            } catch (e) {
              setError(errorText(e))
              onSendFailed?.(errorText(e), sent)
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? "Signing…" : "Confirm and sign"}
        </Button>
      </div>
      <p className="text-[11px] text-sub">
        Signed with ML-DSA-65 (post-quantum) inside the wallet. Your key never leaves it.
      </p>
    </Card>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line border-dashed p-6 text-center text-sm text-sub">
      {children}
    </div>
  )
}

export function Spinner() {
  return (
    <div
      className="mx-auto my-6 h-6 w-6 animate-spin rounded-full border-2 border-line border-t-accent"
      role="status"
      aria-label="Loading"
    />
  )
}

/**
 * What the wallet shows instead of chain data when it can't read the chain: which network,
 * why, and what to do. "Connecting" is bounded by the connection timeout, so it never spins
 * for long; after a failure the wallet keeps trying on its own.
 */
export function NotConnected({ compact }: { compact?: boolean }) {
  const connection = useConnection()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  if (connection.state === "connected") return null
  const name = connection.network?.name ?? "Silt"
  if (connection.state === "connecting")
    return (
      <div
        className="flex items-center gap-2 text-[11px] text-sub"
        role="status"
        data-testid="connecting"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-line" />
        Connecting to {name}…
      </div>
    )
  const why =
    connection.state === "no-node"
      ? "No Silt node is set for this network. Choose one in Settings."
      : `${connection.reason.replace(/\.$/, "")}. The wallet keeps trying every few seconds.`
  return (
    <div
      className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4"
      role="alert"
      data-testid="not-connected"
    >
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-ask" />
        <span className="font-semibold text-sm">Not connected to {name}</span>
      </div>
      <p className="text-sub text-xs leading-snug [overflow-wrap:anywhere]">{why}</p>
      {!compact && (
        <p className="text-sub text-xs leading-snug">
          Your accounts and keys are safe in the wallet. Balances and actions come back once it
          reconnects.
        </p>
      )}
      <div className="flex gap-2">
        {connection.state === "offline" && (
          <Button
            kind="secondary"
            className="h-8 px-3 text-xs"
            onClick={() => queryClient.invalidateQueries()}
          >
            Try again
          </Button>
        )}
        <Button kind="secondary" className="h-8 px-3 text-xs" onClick={() => navigate("/settings")}>
          Network settings
        </Button>
      </div>
    </div>
  )
}

/**
 * Shows its children once the wallet can read the chain; until then, the reason. If the
 * connection drops later, the screen stays (a form or a review in progress isn't lost) with
 * the notice above it.
 */
export function NeedsChain({ title, children }: { title: string; children: ReactNode }) {
  const connection = useConnection()
  const [seen, setSeen] = useState(false)
  const connected = connection.state === "connected"
  useEffect(() => {
    if (connected) setSeen(true)
  }, [connected])
  if (connected || seen)
    return (
      <>
        {!connected && (
          <div className="px-4 pt-3">
            <NotConnected compact />
          </div>
        )}
        {children}
      </>
    )
  return (
    <Screen title={title}>
      <NotConnected />
    </Screen>
  )
}
