// SPDX-License-Identifier: GPL-3.0-or-later
// The background side of the dApp connection (WALLET-DAPP-API.md, plan task D8).
//
// - A site's origin comes from the browser (port.sender), never from the page.
// - Sites must be on the allow-list, then connected by the user, who picks the accounts shared.
// - A submit is queued and shown in a wallet window. The window decodes, previews, signs and
//   submits, and reports each status here; this service forwards it to the page and watches for
//   finality. The background never signs for a site without the user approving in that window.
import { log } from "@common/log"
import {
  type DappAccount,
  type DappError,
  type DappNetwork,
  DAPP_PORT,
  type ErrorCode,
  isAllowedOrigin,
  isDappCall,
  type SubmitRequest,
  TERMINAL,
  type TxStatus,
} from "@common/siltDapp"
import type { Account } from "@talismn/keyring"
import { BehaviorSubject } from "rxjs"
import { windowManager } from "../../libs/WindowManager"
import { keyringStore } from "../keyring/store"

export type Site = { origin: string; name: string; accounts: string[]; connectedAt: number }
export type Sites = Record<string, Site>

/** What the wallet window sees of a waiting request. */
export type DappRequestView =
  | { id: string; origin: string; name: string; kind: "connect" }
  | { id: string; origin: string; name: string; kind: "submit"; request: SubmitRequest }

const SITES_KEY = "siltSites"
const NETWORK_KEY = "siltNetwork"
const MAINNET_NAME = "Silt mainnet (v2)"

const fail = (code: ErrorCode, message: string): DappError => ({ code, message })

type Queued = {
  view: DappRequestView
  port: chrome.runtime.Port
  /** the window has shown this request to the user (after unlock) */
  shown: boolean
  /** connect: the accounts the user picked, or an error */
  onConnect?: (r: string[] | DappError) => void
  /** submit: every status; the last one is terminal */
  onStatus?: (s: TxStatus) => void
  last?: TxStatus
}

export async function readSites(): Promise<Sites> {
  return ((await chrome.storage.local.get(SITES_KEY))[SITES_KEY] ?? {}) as Sites
}

async function writeSites(sites: Sites) {
  await chrome.storage.local.set({ [SITES_KEY]: sites })
}

export async function revokeSite(origin: string) {
  const sites = await readSites()
  delete sites[origin]
  await writeSites(sites)
}

const kindOf = (a: Account): DappAccount["kind"] | null =>
  a.type !== "keypair"
    ? null
    : a.curve === "silt-legacy-mldsa65"
      ? "legacy"
      : a.curve === "silt-mldsa65"
        ? "v2"
        : null

async function accountsFor(origin: string): Promise<DappAccount[] | null> {
  const site = (await readSites())[origin]
  if (!site) return null
  const all = await keyringStore.getAccounts()
  return site.accounts.flatMap((address) => {
    const a = all.find((x) => x.address === address)
    const kind = a && kindOf(a)
    return a && kind ? [{ address, name: a.name, kind }] : []
  })
}

/** One JSON-RPC call over a short-lived WebSocket. */
function rpc<T>(endpoint: string, method: string, params: unknown[] = []): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const ws = new WebSocket(endpoint)
    const timer = setTimeout(() => {
      ws.close()
      reject(new Error(`No answer from ${endpoint}`))
    }, 8000)
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, jsonrpc: "2.0", method, params }))
    ws.onerror = () => {
      clearTimeout(timer)
      reject(new Error(`Cannot reach ${endpoint}`))
    }
    ws.onmessage = (e) => {
      clearTimeout(timer)
      ws.close()
      const msg = JSON.parse(String(e.data))
      if (msg.error) reject(new Error(msg.error.message))
      else resolve(msg.result as T)
    }
  })
}

async function readNetworkSetting(): Promise<{
  name: string
  endpoint: string
  genesis: string | null
}> {
  const n = (await chrome.storage.local.get(NETWORK_KEY))[NETWORK_KEY] as
    | { name: string; endpoint: string; genesis: string | null }
    | undefined
  return n ?? { name: MAINNET_NAME, endpoint: "", genesis: null }
}

export async function networkInfo(): Promise<DappNetwork> {
  const n = await readNetworkSetting()
  if (!n.endpoint) throw new Error("Silt Wallet has no node set. Choose one in its Settings.")
  const [genesisHash, version] = await Promise.all([
    rpc<string>(n.endpoint, "chain_getBlockHash", [0]),
    rpc<{ specVersion: number }>(n.endpoint, "state_getRuntimeVersion"),
  ])
  if (n.genesis && n.genesis.toLowerCase() !== genesisHash.toLowerCase())
    throw new Error("Silt Wallet's node is on another chain than the one pinned in its Settings.")
  return { genesisHash, name: n.name, endpoint: n.endpoint, specVersion: version.specVersion }
}

/**
 * Wait until `blockHash` at `blockNumber` is finalized. Resolves false if another block was
 * finalized at that height (the transaction's block was dropped in a reorganisation).
 */
async function waitFinal(blockHash: string, blockNumber: number, timeoutMs = 10 * 60_000) {
  const { endpoint } = await readNetworkSetting()
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    const head = await rpc<string>(endpoint, "chain_getFinalizedHead").catch(() => null)
    const header = head
      ? await rpc<{ number: string }>(endpoint, "chain_getHeader", [head]).catch(() => null)
      : null
    if (header && Number.parseInt(header.number, 16) >= blockNumber) {
      const canonical = await rpc<string>(endpoint, "chain_getBlockHash", [blockNumber])
      return canonical.toLowerCase() === blockHash.toLowerCase()
    }
    await new Promise((r) => setTimeout(r, 2000))
  }
  throw new Error("Finality took too long")
}

class DappService {
  readonly requests$ = new BehaviorSubject<DappRequestView[]>([])
  #queue: Queued[] = []
  #nextId = 1
  #windowId?: number
  #opening?: Promise<void>
  #listeners = new Set<() => void>()

  constructor() {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && (SITES_KEY in changes || NETWORK_KEY in changes)) this.#changed()
    })
    keyringStore.accounts$.subscribe(() => this.#changed())
  }

  #changed() {
    for (const l of this.#listeners) l()
  }

  #publish() {
    this.requests$.next(this.#queue.map((q) => q.view))
  }

  async #openWindow() {
    if (this.#windowId !== undefined || this.#opening) return this.#opening
    this.#opening = (async () => {
      this.#windowId = await windowManager.popupOpen("?embedded#/dapp", () => {
        this.#windowId = undefined
        this.#onWindowClosed()
      })
    })().finally(() => {
      this.#opening = undefined
    })
    return this.#opening
  }

  #onWindowClosed() {
    for (const q of [...this.#queue]) {
      if (q.view.kind === "connect")
        this.#answerConnect(
          q.view.id,
          q.shown
            ? fail("Rejected", "The user closed the request.")
            : fail("Locked", "The wallet stayed locked.")
        )
      else if (!q.last || q.last.status === "awaiting-approval")
        this.status(q.view.id, {
          id: q.view.id,
          status: "rejected",
          error: q.shown
            ? fail("Rejected", "The user closed the request.")
            : fail("Locked", "The wallet stayed locked."),
        })
      else if (q.last.status === "submitted")
        this.status(q.view.id, {
          ...q.last,
          status: "dropped",
          error: fail(
            "Dropped",
            "The wallet window closed before the transaction was in a block. Check the account's activity before trying again."
          ),
        })
    }
  }

  #enqueue(q: Omit<Queued, "shown">) {
    this.#queue.push({ ...q, shown: false })
    this.#publish()
    this.#openWindow().catch((e) => log.error("Silt Wallet: cannot open the request window", e))
  }

  #remove(id: string) {
    this.#queue = this.#queue.filter((q) => q.view.id !== id)
    this.#publish()
  }

  markShown(id: string) {
    const q = this.#queue.find((x) => x.view.id === id)
    if (q) q.shown = true
  }

  #answerConnect(id: string, r: string[] | DappError) {
    const q = this.#queue.find((x) => x.view.id === id)
    if (q?.view.kind !== "connect") return
    this.#remove(id)
    q.onConnect?.(r)
  }

  async approveConnect(id: string, accounts: string[]) {
    const q = this.#queue.find((x) => x.view.id === id)
    if (q?.view.kind !== "connect") throw new Error("That request is gone")
    if (!accounts.length) throw new Error("Choose at least one account")
    const own = await keyringStore.getAccounts()
    for (const a of accounts)
      if (!own.some((x) => x.address === a && kindOf(x))) throw new Error("Unknown account")
    const sites = await readSites()
    sites[q.view.origin] = {
      origin: q.view.origin,
      name: q.view.name,
      accounts,
      connectedAt: Date.now(),
    }
    await writeSites(sites)
    this.#answerConnect(id, accounts)
  }

  reject(id: string, error: DappError) {
    const q = this.#queue.find((x) => x.view.id === id)
    if (!q) return
    if (q.view.kind === "connect") this.#answerConnect(id, error)
    else this.status(id, { id, status: error.code === "Rejected" ? "rejected" : "failed", error })
  }

  /** A status from the wallet window (or from the finality watch) for a submit request. */
  status(id: string, s: TxStatus) {
    const q = this.#queue.find((x) => x.view.id === id)
    if (q?.view.kind !== "submit") return
    const status = { ...s, id }
    q.last = status
    q.onStatus?.(status)
    if (TERMINAL.includes(status.status)) {
      this.#remove(id)
      return
    }
    if (status.status === "in-block" && status.blockHash && status.blockNumber !== undefined) {
      // Done with the window; the page waits for finality, which the background watches.
      this.#remove(id)
      waitFinal(status.blockHash, status.blockNumber).then(
        (final) =>
          q.onStatus?.(
            final
              ? { ...status, status: "final" }
              : {
                  ...status,
                  status: "dropped",
                  error: fail("Dropped", "The block with this transaction was not finalized."),
                }
          ),
        (e) =>
          q.onStatus?.({
            ...status,
            status: "dropped",
            error: fail("Dropped", e instanceof Error ? e.message : String(e)),
          })
      )
    }
  }

  /** A content-script port from a website tab. */
  handlePort(port: chrome.runtime.Port) {
    const sender = port.sender
    const url = sender?.url ? new URL(sender.url) : undefined
    const origin = sender?.origin ?? url?.origin ?? ""
    const trusted =
      port.name === DAPP_PORT &&
      sender?.id === chrome.runtime.id &&
      !!sender.tab &&
      sender.frameId === 0 &&
      isAllowedOrigin(origin)
    const subs = new Map<number, () => void>()
    const mine = new Set<string>()
    let alive = true

    const post = (msg: Record<string, unknown>) => {
      if (!alive) return
      try {
        port.postMessage(msg)
      } catch {
        alive = false
      }
    }
    const reply = (id: number, result: unknown) => post({ id, result })
    const error = (id: number, e: DappError) => post({ id, error: e })

    port.onDisconnect.addListener(() => {
      alive = false
      for (const off of subs.values()) off()
      subs.clear()
      // Requests the user hasn't acted on go away with the tab.
      for (const id of mine) {
        const q = this.#queue.find((x) => x.view.id === id)
        if (q && (!q.last || q.last.status === "awaiting-approval")) this.#remove(id)
      }
    })

    const connected = async () => (await readSites())[origin] !== undefined

    port.onMessage.addListener(async (msg: { id: number; method: string; params?: unknown }) => {
      const { id, method, params } = msg ?? {}
      if (typeof id !== "number") return
      if (!trusted)
        return error(id, fail("Unauthorized", "Silt Wallet doesn't connect to this site."))
      try {
        switch (method) {
          case "enable": {
            if (await connected()) return reply(id, true)
            const name = String((params as { name?: string })?.name ?? "").slice(0, 64) || origin
            const reqId = `c${this.#nextId++}`
            mine.add(reqId)
            this.#enqueue({
              view: { id: reqId, origin, name, kind: "connect" },
              port,
              onConnect: (r) => (Array.isArray(r) ? reply(id, true) : error(id, r)),
            })
            return
          }
          case "accounts.get": {
            const accounts = await accountsFor(origin)
            return accounts
              ? reply(id, accounts)
              : error(id, fail("Unauthorized", "Not connected."))
          }
          case "accounts.subscribe": {
            if (!(await connected())) return error(id, fail("Unauthorized", "Not connected."))
            const push = () =>
              accountsFor(origin).then(
                (a) => post({ id, event: a ?? [] }),
                () => {}
              )
            this.#listeners.add(push)
            subs.set(id, () => this.#listeners.delete(push))
            push()
            return
          }
          case "network": {
            if (!(await connected())) return error(id, fail("Unauthorized", "Not connected."))
            return reply(id, await networkInfo())
          }
          case "network.subscribe": {
            if (!(await connected())) return error(id, fail("Unauthorized", "Not connected."))
            let last = ""
            const push = () =>
              networkInfo().then(
                (n) => {
                  const key = JSON.stringify(n)
                  if (key !== last) post({ id, event: n })
                  last = key
                },
                () => {}
              )
            this.#listeners.add(push)
            subs.set(id, () => this.#listeners.delete(push))
            push()
            return
          }
          case "unsubscribe": {
            const sub = Number((params as { id?: number })?.id)
            subs.get(sub)?.()
            subs.delete(sub)
            return reply(id, true)
          }
          case "submit":
            return this.#submit(id, origin, params as SubmitRequest, port, mine, post)
          default:
            return error(id, fail("UnsupportedCall", `Unknown method ${String(method)}`))
        }
      } catch (e) {
        error(id, fail("ChainError", e instanceof Error ? e.message : String(e)))
      }
    })
  }

  async #submit(
    pageId: number,
    origin: string,
    request: SubmitRequest,
    port: chrome.runtime.Port,
    mine: Set<string>,
    post: (m: Record<string, unknown>) => void
  ) {
    const id = `s${this.#nextId++}`
    let done = false
    const emit = (s: TxStatus) => {
      if (done) return
      if (TERMINAL.includes(s.status)) {
        done = true
        post({ id: pageId, result: s })
      } else post({ id: pageId, event: s })
    }
    const refuse = (code: ErrorCode, message: string) =>
      emit({ id, status: code === "Rejected" ? "rejected" : "failed", error: fail(code, message) })

    const accounts = await accountsFor(origin)
    if (!accounts) return refuse("Unauthorized", "Not connected.")
    if (!request || typeof request !== "object") return refuse("BadArgs", "Missing request")
    if (!accounts.some((a) => a.address === request.address))
      return refuse("UnknownAccount", "That account isn't shared with this site.")
    if (!isDappCall(request.call))
      return refuse(
        "UnsupportedCall",
        `Silt Wallet doesn't sign ${String(request.call?.pallet)}.${String(request.call?.method)} for websites.`
      )
    let network: DappNetwork
    try {
      network = await networkInfo()
    } catch (e) {
      return refuse("WrongNetwork", e instanceof Error ? e.message : String(e))
    }
    if (String(request.genesisHash).toLowerCase() !== network.genesisHash.toLowerCase())
      return refuse(
        "WrongNetwork",
        `Silt Wallet is on ${network.name} (${network.genesisHash.slice(0, 10)}…).`
      )

    mine.add(id)
    const memo = typeof request.memo === "string" ? request.memo.slice(0, 200) : undefined
    this.#enqueue({
      view: { id, origin, name: origin, kind: "submit", request: { ...request, memo } },
      port,
      onStatus: emit,
    })
    emit({ id, status: "awaiting-approval" })
  }
}

export const dappService = new DappService()
