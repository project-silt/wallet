// SPDX-License-Identifier: GPL-3.0-or-later
// SILT and alpha per subnet, free vs staked. Alpha is valued at the order book's last trade
// price (on-chain), never a third-party price feed.
import type { Account } from "@talismn/keyring"
import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { formatAmount, formatPrice } from "../chain/units"
import {
  useAccounts,
  useBalance,
  useChainInfo,
  useConnection,
  useCurrentAccount,
  useLastPrices,
  usePositions,
  useSettings,
  useSubnets,
} from "../hooks"
import { updateSettings } from "../settings"
import { Amount, Card, cx, Empty, Identicon, NotConnected, Spinner, shorten } from "../ui"
import { StartEarning } from "./Staking"

export function AccountSwitcher() {
  const accounts = (useAccounts() ?? []).filter((a) => a.type !== "contact")
  const current = useCurrentAccount()
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  if (!current) return null
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-xl px-1 py-1 text-left hover:bg-second"
        aria-expanded={open}
      >
        <Identicon address={current.address} size={28} />
        <span className="flex flex-col leading-tight">
          <span className="font-semibold text-sm">{current.name}</span>
          <span className="font-mono text-[11px] text-sub">{shorten(current.address)}</span>
        </span>
        <span className="text-sub">▾</span>
      </button>
      {open && (
        <div className="absolute top-12 left-0 z-10 w-72 rounded-2xl border border-line bg-surface p-1 shadow-xl">
          {accounts.map((a) => (
            <button
              type="button"
              key={a.address}
              className={cx(
                "flex w-full items-center gap-2 rounded-xl p-2 text-left hover:bg-second",
                a.address === current.address && "bg-mint"
              )}
              onClick={async () => {
                await updateSettings({ selectedAccount: a.address })
                setOpen(false)
              }}
            >
              <Identicon address={a.address} size={24} />
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-sm">{a.name}</span>
                <span className="font-mono text-[11px] text-sub">{shorten(a.address)}</span>
              </span>
              <AccountKind account={a} />
            </button>
          ))}
          <button
            type="button"
            className="w-full rounded-xl p-2 text-left text-accent text-sm hover:bg-second"
            onClick={() => navigate("/accounts/add")}
          >
            + Add account
          </button>
        </div>
      )}
    </div>
  )
}

export function AccountKind({ account }: { account: Account }) {
  const label =
    account.type === "watch-only"
      ? "Watch"
      : account.type === "keypair" && account.curve === "silt-legacy-mldsa65"
        ? "Legacy"
        : null
  return label ? (
    <span className="rounded-md bg-second px-1.5 py-0.5 text-[10px] text-sub">{label}</span>
  ) : null
}

function ChainStatus() {
  const connection = useConnection()
  const info = useChainInfo()
  if (connection.state !== "connected") return <NotConnected compact />
  return (
    <div className="flex items-center gap-2 text-[11px] text-sub" data-testid="chain-status">
      <span className="h-2 w-2 rounded-full bg-bid" />
      {connection.network.name}
      {info.data && (
        <>
          {" "}
          · block #{info.data.best.toLocaleString()} · finalized #
          {info.data.finalized.toLocaleString()}
        </>
      )}
    </div>
  )
}

export function Portfolio({ frame }: { frame: string }) {
  const account = useCurrentAccount()
  const settings = useSettings()
  const balance = useBalance(account?.address)
  const positions = usePositions(account?.address)
  const subnets = useSubnets()
  const prices = useLastPrices((positions.data ?? []).map((p) => p.netuid))
  const navigate = useNavigate()
  const hide = !!settings?.hideBalances
  const offline = useConnection().state !== "connected"

  if (!account) return <Empty>No accounts yet.</Empty>
  const symbol = (n: number) => subnets.data?.find((s) => s.netuid === n)?.symbol ?? `SN${n}`
  const glyph = (n: number) => subnets.data?.find((s) => s.netuid === n)?.glyph || "·"
  const name = (n: number) => subnets.data?.find((s) => s.netuid === n)?.name ?? `Subnet ${n}`
  const alphaValue = (positions.data ?? []).reduce((sum, p) => {
    const price = prices.data?.[p.netuid]
    if (!price) return sum
    return sum + ((p.free + p.stakedTotal) * BigInt(price.n)) / BigInt(price.d)
  }, 0n)
  const total = (balance.data ? balance.data.free + balance.data.reserved : 0n) + alphaValue

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <div className="flex items-center justify-between">
        <AccountSwitcher />
        {frame === "popup" && (
          <button
            type="button"
            title="Open full screen"
            className="rounded-lg px-2 py-1 text-sub hover:text-text"
            onClick={() => chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html#/") })}
          >
            ⤢
          </button>
        )}
      </div>
      <ChainStatus />
      {account.type === "keypair" && <StartEarning address={account.address} />}
      <Card className="flex flex-col gap-1">
        <span className="text-sub text-xs">Total value</span>
        <span className="font-semibold text-3xl tabular-nums" data-testid="total">
          {balance.data ? (hide ? "•••" : formatAmount(total)) : offline ? "–" : "…"}{" "}
          <span className="text-lg text-sub">SILT</span>
        </span>
        <button
          type="button"
          className="self-start text-[11px] text-sub hover:text-text"
          onClick={() => updateSettings({ hideBalances: !hide })}
        >
          {hide ? "Show amounts" : "Hide amounts"}
        </button>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {[
            ["/send", "Send", "↑"],
            ["/receive", "Receive", "↓"],
            ["/stake", "Stake", "◆"],
            ["/trade", "Trade", "⇅"],
          ].map(([to, label, icon]) => (
            <button
              key={to}
              type="button"
              onClick={() => navigate(to)}
              className="flex flex-col items-center gap-1 rounded-xl bg-second py-2 text-xs hover:bg-raised"
            >
              <span className="text-accent text-base">{icon}</span>
              {label}
            </button>
          ))}
        </div>
      </Card>

      <h2 className="mt-1 font-semibold text-sub text-xs uppercase tracking-wide">SILT</h2>
      <Card>
        {balance.data ? (
          <div className="flex items-center gap-3">
            <img src="/silt.svg" alt="" className="h-8 w-8" />
            <div className="flex flex-1 flex-col">
              <span className="font-semibold">SILT</span>
              <span className="text-[11px] text-sub">
                {balance.data.reserved > 0n ? (
                  <>
                    Held: <Amount grains={balance.data.reserved} unit="" hide={hide} /> (staking,
                    open offers)
                  </>
                ) : (
                  "Native token, pays all fees"
                )}
              </span>
            </div>
            <span className="text-right font-semibold" data-testid="silt-free">
              <Amount grains={balance.data.free} unit="" hide={hide} />
            </span>
          </div>
        ) : offline ? (
          <span className="text-sm text-sub">
            Not connected. The balance shows once it reconnects.
          </span>
        ) : balance.error ? (
          <span className="text-sm text-sub">Can't read the balance: {balance.error.message}</span>
        ) : (
          <Spinner />
        )}
      </Card>

      <h2 className="mt-1 font-semibold text-sub text-xs uppercase tracking-wide">Subnet alpha</h2>
      {positions.data && positions.data.length === 0 && (
        <Empty>No alpha yet. Buy some on the order book in Trade.</Empty>
      )}
      {positions.data?.map((p) => {
        const price = prices.data?.[p.netuid]
        return (
          <Card key={p.netuid} className="flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-mint font-semibold text-accent text-sm">
                {glyph(p.netuid)}
              </span>
              <div className="flex flex-1 flex-col">
                <span className="font-semibold">{name(p.netuid)}</span>
                <span className="text-[11px] text-sub">
                  {symbol(p.netuid) !== `SN${p.netuid}` && `${symbol(p.netuid)} · `}SN{p.netuid} ·
                  last price {price ? `${formatPrice(price)} SILT` : "no trades yet"}
                </span>
              </div>
              <span className="text-right font-semibold">
                <Amount grains={p.free + p.stakedTotal} unit={symbol(p.netuid)} hide={hide} />
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-second px-2 py-1.5">
                <span className="text-sub">Staked</span>
                <div className="font-semibold">
                  <Amount grains={p.stakedTotal} unit="" hide={hide} />
                </div>
              </div>
              <div className="rounded-lg bg-second px-2 py-1.5">
                <span className="text-sub">Free</span>
                <div className="font-semibold">
                  <Amount grains={p.free} unit="" hide={hide} />
                </div>
              </div>
            </div>
          </Card>
        )
      })}
    </div>
  )
}
