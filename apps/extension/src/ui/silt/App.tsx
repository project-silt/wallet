// SPDX-License-Identifier: GPL-3.0-or-later
// Silt Wallet v2: one app for the toolbar popup, the full-tab dashboard and first-run setup.
import { type ReactNode, useEffect } from "react"
import { Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom"
import { api } from "../api"
import { useAccounts, useAuth, useOnboarded } from "./hooks"
import { About } from "./screens/About"
import { AccountAdd, Accounts } from "./screens/Accounts"
import { Activity } from "./screens/Activity"
import { AddressBook } from "./screens/AddressBook"
import { ConnectedSites, DappRequests } from "./screens/Dapp"
import { Onboarding, Unlock } from "./screens/Onboarding"
import { Portfolio } from "./screens/Portfolio"
import { Receive } from "./screens/Receive"
import { Send } from "./screens/Send"
import { Settings } from "./screens/Settings"
import { Stake } from "./screens/Stake"
import { Trade } from "./screens/Trade"
import { cx, NeedsChain, Spinner } from "./ui"

export type Frame = "popup" | "dashboard" | "onboarding"

const NAV: [string, string, string][] = [
  ["/", "Portfolio", "◎"],
  ["/trade", "Trade", "⇅"],
  ["/stake", "Stake", "◆"],
  ["/activity", "Activity", "≡"],
  ["/settings", "More", "⋯"],
]

const SIDE: [string, string][] = [
  ["/", "Portfolio"],
  ["/send", "Send"],
  ["/receive", "Receive"],
  ["/stake", "Stake"],
  ["/trade", "Trade"],
  ["/activity", "Activity"],
  ["/accounts", "Accounts"],
  ["/contacts", "Address book"],
  ["/sites", "Connected sites"],
  ["/settings", "Settings"],
  ["/about", "About"],
]

function KeepAlive() {
  // Keep the background awake and the auto-lock timer fresh while a wallet page is open.
  useEffect(() => {
    const t = setInterval(() => {
      api.keepalive().catch(() => {})
    }, 10_000)
    const touch = () => api.keepunlocked().catch(() => {})
    window.addEventListener("pointerdown", touch)
    window.addEventListener("keydown", touch)
    return () => {
      clearInterval(t)
      window.removeEventListener("pointerdown", touch)
      window.removeEventListener("keydown", touch)
    }
  }, [])
  return null
}

function Shell({ frame, children }: { frame: Frame; children: ReactNode }) {
  if (frame === "popup")
    return (
      <div className="flex h-full flex-col">
        <main className="flex min-h-0 flex-1 flex-col">{children}</main>
        <nav className="grid h-14 shrink-0 grid-cols-5 border-quiet border-t bg-surface">
          {NAV.map(([to, label, icon]) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                cx(
                  "flex flex-col items-center justify-center gap-0.5 font-medium text-[10px]",
                  isActive ? "text-accent" : "text-sub hover:text-text"
                )
              }
            >
              <span aria-hidden className="text-base leading-none">
                {icon}
              </span>
              {label}
            </NavLink>
          ))}
        </nav>
      </div>
    )
  return (
    <div className="mx-auto flex min-h-screen max-w-5xl gap-6 px-6 py-6">
      <aside className="sticky top-6 flex h-fit w-48 shrink-0 flex-col gap-1">
        <div className="mb-4 flex items-center gap-2 px-2">
          <img src="/silt.svg" alt="" className="h-7 w-7" />
          <span className="font-semibold text-base">Silt Wallet</span>
        </div>
        {SIDE.map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={({ isActive }) =>
              cx(
                "rounded-lg px-3 py-2 text-sm",
                isActive ? "bg-mint font-semibold text-text" : "text-sub hover:text-text"
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </aside>
      <main className="flex min-w-0 max-w-xl flex-1 flex-col rounded-2xl border border-quiet bg-bg">
        {children}
      </main>
    </div>
  )
}

export function SiltApp({ frame }: { frame: Frame }) {
  const auth = useAuth()
  const onboarded = useOnboarded()
  const accounts = useAccounts()
  const location = useLocation()

  useEffect(() => {
    if (frame === "popup" && window.location.search !== "?embedded")
      document.documentElement.classList.add("tab")
  }, [frame])

  if (auth === "UNKNOWN" || onboarded === undefined || accounts === undefined) return <Spinner />

  // First run: password, then the first account.
  if (!onboarded || frame === "onboarding") {
    if (frame === "popup")
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
          <img src="/silt.svg" alt="" className="h-14 w-14" />
          <p className="text-sm text-sub">Set up Silt Wallet in a full tab.</p>
          <button
            type="button"
            className="font-semibold text-accent"
            onClick={() => api.onboardOpen()}
          >
            Open setup
          </button>
        </div>
      )
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col py-8">
        <Onboarding hasPassword={auth === "TRUE" || accounts.length > 0} done={!!onboarded} />
      </div>
    )
  }

  // A website's request window: no navigation, just the request (after unlock, below).
  const isRequest = location.pathname === "/dapp"

  if (auth !== "TRUE")
    return (
      <div
        className={
          frame === "popup"
            ? "flex h-full flex-col"
            : "mx-auto flex min-h-screen max-w-md flex-col py-8"
        }
      >
        <Unlock />
      </div>
    )

  if (isRequest)
    return (
      <div className="flex h-full flex-col">
        <KeepAlive />
        <DappRequests />
      </div>
    )

  return (
    <Shell frame={frame}>
      <KeepAlive />
      <Routes location={location}>
        <Route path="/" element={<Portfolio frame={frame} />} />
        <Route
          path="/send"
          element={
            <NeedsChain title="Send">
              <Send />
            </NeedsChain>
          }
        />
        <Route path="/receive" element={<Receive />} />
        <Route
          path="/stake"
          element={
            <NeedsChain title="Stake">
              <Stake />
            </NeedsChain>
          }
        />
        <Route
          path="/trade"
          element={
            <NeedsChain title="Trade">
              <Trade />
            </NeedsChain>
          }
        />
        <Route path="/activity" element={<Activity />} />
        <Route path="/accounts" element={<Accounts />} />
        <Route path="/accounts/add" element={<AccountAdd />} />
        <Route path="/contacts" element={<AddressBook />} />
        <Route path="/sites" element={<ConnectedSites />} />
        <Route path="/settings" element={<Settings frame={frame} />} />
        <Route path="/about" element={<About />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  )
}
