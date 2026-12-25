import "@ui/styles/styles.css"

import { Subscribe } from "@react-rxjs/core"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { NotificationsContainer } from "@ui/components/Notifications/NotificationsContainer"
import { SuspenseTracker } from "@ui/components/SuspenseTracker"
import { TalismanErrorBoundary } from "@ui/components/TalismanErrorBoundary"
import { useKeepBackgroundOpen } from "@ui/hooks/useKeepBackgroundOpen"
import { type KeepWalletUnlockedMode, useKeepWalletUnlocked } from "@ui/hooks/useKeepWalletUnlocked"
import { Fragment, type ReactNode, Suspense, useRef } from "react"
import { createRoot } from "react-dom/client"
import { HashRouter } from "react-router-dom"

import { useChainKey, useMainnetWatch } from "./silt/hooks"
import { useSiltNetwork } from "./state/bittensor"
import { useApplyTheme } from "./state/theme"
import { type FontFamily, preloadFonts } from "./util/preloadFonts"

const FONT_FAMILIES_DEFAULT: FontFamily[] = ["Inter"]
const FONT_FAMILIES_ONBOARDING: FontFamily[] = ["Inter", "Unbounded"]
const FONT_FAMILIES =
  window.location.pathname === "/onboarding.html" ? FONT_FAMILIES_ONBOARDING : FONT_FAMILIES_DEFAULT
preloadFonts(FONT_FAMILIES)

const KeepBackgroundOpen = () => {
  useKeepBackgroundOpen()
  return null
}
const KeepWalletUnlocked = ({ mode }: { mode?: KeepWalletUnlockedMode }) => {
  useKeepWalletUnlocked({ mode })
  return null
}

// Screens read the network in use as a constant (state/bittensor.ts), so nothing renders before it is
// known and everything starts over when it changes. A screen with an open review stays: it says
// itself that the network changed, so nothing is prepared again for the new one unseen (MC-1).
// 4.4.3: onboarding reads nothing from the chain, so it never starts over. It used to: when the
// first mainnet check finished during onboarding, the new account's words were lost before they
// were shown, and the wallet went straight to the portfolio.
const SiltNetworkGate = ({ children, stay }: { children: ReactNode; stay?: boolean }) => {
  useSiltNetwork()
  const key = useChainKey()
  const first = useRef("")
  if (key && !first.current) first.current = key
  const shown = stay ? first.current : key
  return shown ? <Fragment key={shown}>{children}</Fragment> : null
}

const ApplyTheme = () => {
  useApplyTheme()
  return null
}

const MainnetWatch = () => {
  useMainnetWatch()
  return null
}

const queryClient = new QueryClient()

const container = document.getElementById("root")

export type RenderTalismanOptions = {
  /** Sets whether the wallet autolock timer should be restarted on a user-interaction, or on a 10s interval. */
  keepWalletUnlockedMode?: KeepWalletUnlockedMode
  /** Never start the app over when the network changes (onboarding: it reads no chain). */
  keepOnNetworkChange?: boolean
}

// render a context dependent app with all providers
// could possibly re-org this slightly better
export const renderTalisman = (
  app: ReactNode,
  { keepWalletUnlockedMode, keepOnNetworkChange }: RenderTalismanOptions = {}
) => {
  if (!container) throw new Error("#root element not found.")
  const root = createRoot(container)
  // NB: no <StrictMode>. React 19's StrictMode double-invokes mount (mount→unmount→remount),
  // which tears down @react-rxjs/core's <Subscribe> subscription on the intermediate unmount.
  // useStateObservable then reads via getSnapshot during render against a torn-down subscription
  // and throws NoSubscribersError, crashing the app on load (dev only — StrictMode is inert in
  // prod). react-rxjs 0.10.8 (latest) has no React-19 StrictMode fix. Re-add if/when it does.
  root.render(
    <TalismanErrorBoundary>
      <Suspense fallback={<SuspenseTracker name="Root" />}>
        <KeepBackgroundOpen />
        <KeepWalletUnlocked mode={keepWalletUnlockedMode} />
        <Subscribe>
          <ApplyTheme />
          <QueryClientProvider client={queryClient}>
            <MainnetWatch />
            <SiltNetworkGate stay={keepOnNetworkChange}>
              <HashRouter>{app}</HashRouter>
            </SiltNetworkGate>
            <NotificationsContainer />
          </QueryClientProvider>
        </Subscribe>
      </Suspense>
    </TalismanErrorBoundary>
  )
}
