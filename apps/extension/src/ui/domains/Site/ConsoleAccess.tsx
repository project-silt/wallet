// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.1: the site bar on a Silt Console tab before the wallet works there. "Allow Silt Console"
// asks Chrome for that one site; once allowed and the tab has reloaded, the usual account list
// shows (ConnectedAccounts). Allowing connects no account.
import { consoleOriginOf } from "@common/siltDapp"
import { allowConsole, type ConsoleState, consoleState } from "@ui/silt/consoleAllow"
import { type FC, useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

/** "none" for any site that isn't Console, without asking Chrome anything. */
export function useConsoleState(url: string | undefined, tabId: number | undefined) {
  const isConsole = !!consoleOriginOf(url)
  const [state, setState] = useState<ConsoleState>(isConsole ? "checking" : "none")
  const refresh = useCallback(async () => {
    const s = await consoleState(url, tabId)
    setState(s)
    return s
  }, [url, tabId])
  useEffect(() => {
    if (!isConsole) {
      setState("none")
      return
    }
    void refresh()
  }, [isConsole, refresh])
  return { state, refresh }
}

const button =
  "rounded-sm bg-primary px-6 py-3 font-bold text-body-black text-sm hover:bg-primary/80 disabled:opacity-50"

export const ConsoleAccess: FC<{
  url: string | undefined
  host: string | undefined
  tabId: number | undefined
  state: ConsoleState
  refresh: () => Promise<ConsoleState>
}> = ({ url, host, tabId, state, refresh }) => {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)

  const allow = useCallback(() => {
    setBusy(true)
    // no await before this: Chrome needs the click
    allowConsole(url, tabId)
      .then(async (granted) => {
        if (!granted) return
        // the background reloads the tab; look for the wallet there for a few seconds
        for (let i = 0; i < 20; i++) {
          if ((await refresh()) === "ready") return
          await new Promise((r) => setTimeout(r, 500))
        }
      })
      .catch(() => {})
      .finally(() => setBusy(false))
  }, [url, tabId, refresh])

  const reload = useCallback(() => {
    if (typeof tabId === "number") void chrome.tabs.reload(tabId).catch(() => {})
    window.close()
  }, [tabId])

  if (state === "checking") return null
  if (state === "reload")
    return (
      <div className="flex w-full flex-col gap-6 pb-12 text-body-secondary text-xs">
        <div className="my-2" data-testid="console-reload">
          {t("Silt Console is allowed. Reload Console to finish.")}
        </div>
        {typeof tabId === "number" && (
          <button type="button" className={button} onClick={reload}>
            {t("Reload Console")}
          </button>
        )}
      </div>
    )
  return (
    <div className="flex w-full flex-col gap-6 pb-12 text-body-secondary text-xs">
      <div className="my-2" data-testid="console-ask">
        {t("Silt Console needs your OK to use Silt Wallet on {{host}}.", { host })}
      </div>
      <div>
        {t(
          "Chrome will ask you to allow Silt Wallet on this site. It connects no account: Console still asks, and sees only the accounts you choose. You can remove this access at any time."
        )}
      </div>
      <button type="button" className={button} onClick={allow} disabled={busy}>
        {t("Allow Silt Console")}
      </button>
    </div>
  )
}
