// SPDX-License-Identifier: GPL-3.0-or-later
// Runs in the page's own JavaScript world on allowed sites only (see ALLOWED_MATCHES) and defines
// window.injectedWeb3["silt-wallet"] (WALLET-DAPP-API.md). It holds no keys and no wallet state:
// every call goes through the content-script bridge to the background, which checks the origin.
import {
  ALLOWED_MATCHES,
  API_VERSION,
  CONTENT_SOURCE,
  type ContentReply,
  type DappError,
  PAGE_SOURCE,
  type PageRequest,
  type SubmitRequest,
  type TxStatus,
} from "@common/siltDapp"
import { defineContentScript } from "wxt/utils/define-content-script"

export default defineContentScript({
  matches: ALLOWED_MATCHES,
  runAt: "document_start",
  world: "MAIN",
  main() {
    type Pending = {
      method: PageRequest["method"]
      params?: unknown
      resolve: (v: unknown) => void
      reject: (e: unknown) => void
      onEvent?: (v: unknown) => void
    }
    let nextId = 1
    const pending = new Map<number, Pending>()

    const toError = (e: DappError) => Object.assign(new Error(e.message), { code: e.code })

    window.addEventListener("message", (ev: MessageEvent) => {
      if (ev.source !== window || ev.origin !== window.location.origin) return
      const msg = ev.data as ContentReply
      if (msg?.source !== CONTENT_SOURCE) return
      if (msg.id === 0 && msg.event === "disconnected") return onDisconnected()
      const p = pending.get(msg.id)
      if (!p) return
      if ("event" in msg) return p.onEvent?.(msg.event)
      if (!p.onEvent) pending.delete(msg.id)
      if (msg.error) p.reject(toError(msg.error))
      else p.resolve(msg.result)
    })

    const send = (
      method: PageRequest["method"],
      params?: unknown,
      onEvent?: (v: unknown) => void
    ): { id: number; done: Promise<unknown> } => {
      const id = nextId++
      const done = new Promise<unknown>((resolve, reject) => {
        pending.set(id, { method, params, resolve, reject, onEvent })
      })
      const req: PageRequest = { source: PAGE_SOURCE, id, method, params }
      window.postMessage(req, window.location.origin)
      return { id, done }
    }
    // Subscriptions are opened again; anything else in flight fails as Dropped.
    const onDisconnected = () => {
      for (const [id, p] of pending) {
        if (p.method === "accounts.subscribe" || p.method === "network.subscribe") {
          window.postMessage(
            { source: PAGE_SOURCE, id, method: p.method, params: p.params },
            window.location.origin
          )
          continue
        }
        pending.delete(id)
        const error = {
          code: "Dropped" as const,
          message: "The wallet restarted. Check your activity before trying again.",
        }
        if (p.method === "submit") p.resolve({ id: String(id), status: "dropped", error })
        else p.reject(toError(error))
      }
    }
    const call = (method: PageRequest["method"], params?: unknown) => send(method, params).done

    const subscribe = (
      method: "accounts.subscribe" | "network.subscribe",
      cb: (v: never) => void
    ) => {
      const { id, done } = send(method, undefined, (v) => cb(v as never))
      done.catch(() => {})
      return () => {
        pending.delete(id)
        call("unsubscribe", { id }).catch(() => {})
      }
    }

    const injected = {
      accounts: {
        get: () => call("accounts.get"),
        subscribe: (cb: (accounts: unknown[]) => void) => subscribe("accounts.subscribe", cb),
      },
      signer: undefined,
      silt: {
        network: () => call("network"),
        capabilities: () => call("capabilities"),
        subscribeNetwork: (cb: (n: unknown) => void) => subscribe("network.subscribe", cb),
        submit: (request: SubmitRequest, onStatus?: (s: TxStatus) => void) => {
          const { id, done } = send("submit", request, (s) => onStatus?.(s as TxStatus))
          return done.then(
            (last) => {
              pending.delete(id)
              onStatus?.(last as TxStatus)
              return last
            },
            (e) => {
              pending.delete(id)
              throw e
            }
          )
        },
      },
    }

    const w = window as unknown as { injectedWeb3?: Record<string, unknown> }
    w.injectedWeb3 = w.injectedWeb3 ?? {}
    w.injectedWeb3["silt-wallet"] = Object.freeze({
      version: API_VERSION,
      enable: async (originName?: string) => {
        await call("enable", { name: String(originName ?? "").slice(0, 64) })
        return injected
      },
    })
  },
})
