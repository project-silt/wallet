// SPDX-License-Identifier: GPL-3.0-or-later
// Isolated-world relay between the page script and the background, on allowed sites only. It
// adds nothing: the background reads the site's origin from the browser (port.sender), never
// from the page's messages.
import {
  ALLOWED_MATCHES,
  CONTENT_SOURCE,
  type ContentReply,
  DAPP_PORT,
  PAGE_SOURCE,
  type PageRequest,
} from "@common/siltDapp"
import { defineContentScript } from "wxt/utils/define-content-script"

export default defineContentScript({
  matches: ALLOWED_MATCHES,
  runAt: "document_start",
  main() {
    let port: chrome.runtime.Port | undefined
    const connect = () => {
      if (port) return port
      const p = chrome.runtime.connect({ name: DAPP_PORT })
      p.onMessage.addListener((msg: Omit<ContentReply, "source">) => {
        window.postMessage({ ...msg, source: CONTENT_SOURCE }, window.location.origin)
      })
      p.onDisconnect.addListener(() => {
        port = undefined
        // The background restarted or the wallet was updated: open requests are lost.
        window.postMessage(
          { source: CONTENT_SOURCE, id: 0, event: "disconnected" },
          window.location.origin
        )
      })
      port = p
      return p
    }
    window.addEventListener("message", (ev: MessageEvent) => {
      if (ev.source !== window || ev.origin !== window.location.origin) return
      const msg = ev.data as PageRequest
      if (msg?.source !== PAGE_SOURCE || typeof msg.id !== "number") return
      connect().postMessage({ id: msg.id, method: msg.method, params: msg.params })
    })
  },
})
