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
  ADVANCED_NOT_ALLOWED,
  advancedRefusal,
  isCall,
  TESTNET_GENESIS,
} from "@common/siltAdvanced"
import {
  DAPP_PORT,
  type DappAccount,
  type DappCapabilities,
  type DappError,
  type DappNetwork,
  dappCallNames,
  type ErrorCode,
  isAllowedOrigin,
  isDappCall,
  type QueuedSubmit,
  SITE_PAYEE_TEXT,
  type SubmitRequest,
  sitePayeeAllowed,
  TERMINAL,
  type TxStatus,
} from "@common/siltDapp"
import { MAINNET_GENESIS } from "@common/siltReviewedShapes"
import type { Account } from "@talismn/keyring"
import { sameAccount } from "@ui/silt/chain/sameAccount"
import { HOTKEY_TEXT } from "@ui/silt/hotkey"
import { pageEvents } from "@ui/silt/siteStatus"
import { BehaviorSubject } from "rxjs"
import {
  ACTIVITY_KEY,
  activityStatus,
  assertUsable,
  MAINNET_KEY,
  NETWORK_KEY,
  NO_GENESIS,
  readActivity,
  readNetwork,
  readSent,
  readStoredNetwork,
} from "../../../ui/silt/settings"
import { windowManager } from "../../libs/WindowManager"
import { keyringStore } from "../keyring/store"
import { consoleGranted } from "./consoleGrant"
import { around, followToFinal, type Range } from "./finality"
import { CHANGED_CALL_TEXT, registryOn, signableCalls } from "./pinned"

export type Site = {
  origin: string
  name: string
  accounts: string[]
  connectedAt: number
  /** Connected sites → "Allow developer calls" (4.5.0): off unless the person turns it on */
  advanced?: boolean
}
export type Sites = Record<string, Site>

/** What the wallet window sees of a waiting request. */
export type DappRequestView =
  | { id: string; origin: string; name: string; kind: "connect" }
  | { id: string; origin: string; name: string; kind: "submit"; request: QueuedSubmit }

const SITES_KEY = "siltSites"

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
  /** submit: the user pressed Approve, so it may have been sent */
  approved?: boolean
  /** submit: it is in a block, and the chain is followed until that can't change any more */
  following?: boolean
  /** its tab is gone */
  left?: boolean
  /** submit: its window is gone. It may have been sent, and Activity says what became of it. */
  closed?: boolean
}

export async function readSites(): Promise<Sites> {
  return ((await chrome.storage.local.get(SITES_KEY))[SITES_KEY] ?? {}) as Sites
}

let lastChange: Promise<unknown> = Promise.resolve()

/** One change at a time: two at once would undo each other, and a forgotten site would stay. */
function changeSites(change: (sites: Sites) => void | Promise<void>): Promise<void> {
  const run = lastChange.then(async () => {
    const sites = await readSites()
    await change(sites)
    await chrome.storage.local.set({ [SITES_KEY]: sites })
  })
  lastChange = run.catch(() => {})
  return run
}

export const revokeSite = (origin: string) =>
  changeSites((sites) => {
    delete sites[origin]
  })

/**
 * A site on the manifest's list, or a Silt Console site the person has allowed (4.5.1). Asked each
 * time: Console access can be removed in Chrome's settings at any moment.
 */
export const siteMayConnect = async (origin: string) =>
  isAllowedOrigin(origin) || (await consoleGranted(origin))

/** Only the wallet's own accounts that can sign may be shared with a site. */
async function assertShareable(accounts: string[]) {
  const own = await keyringStore.getAccounts()
  for (const a of accounts)
    if (!own.some((x) => x.address === a && kindOf(x))) throw new Error("Unknown account")
}

/** The accounts a connected site sees. With none it hears of no account and can't ask for a transaction. */
export async function setSiteAccounts(origin: string, accounts: string[]) {
  await assertShareable(accounts)
  await changeSites((sites) => {
    if (!sites[origin]) throw new Error("That site isn't connected")
    sites[origin] = { ...sites[origin], accounts: [...new Set(accounts)] }
  })
}

/**
 * The popup's site bar (4.5.0): the person connects the open Silt site from the wallet, without
 * the site asking first. Only the wallet's own pages can call this (a private message), only for
 * a site on the allow-list, and only with at least one of the wallet's own signing accounts. A
 * site already connected keeps its name, date and developer-calls setting; only its accounts
 * change. The site learns of it the next time it asks for accounts.
 */
export async function connectSiteFromWallet(origin: string, accounts: string[]) {
  if (!(await siteMayConnect(origin))) throw new Error("Silt Wallet doesn't connect to this site.")
  if (!accounts.length) throw new Error("Choose at least one account")
  await assertShareable(accounts)
  await changeSites((sites) => {
    const unique = [...new Set(accounts)]
    sites[origin] = sites[origin]
      ? { ...sites[origin], accounts: unique }
      : { origin, name: origin, accounts: unique, connectedAt: Date.now() }
  })
}

/**
 * Connected sites → "Allow developer calls" (4.5.0). Only the wallet's own pages can call this
 * (a private message); it can be turned on only while Subnet developer mode is on, checked in the
 * same step that writes it.
 */
export async function setSiteAdvanced(origin: string, on: boolean) {
  await changeSites(async (sites) => {
    if (!sites[origin]) throw new Error("That site isn't connected")
    if (on && !(await developerMode())) throw new Error("Subnet developer mode is off.")
    const { advanced: _, ...site } = sites[origin]
    sites[origin] = on ? { ...site, advanced: true } : site
  })
}

/** Subnet developer mode off turns every site's "Allow developer calls" off with it. */
export async function clearAdvancedUnlessDeveloper() {
  await changeSites(async (sites) => {
    if (await developerMode()) return
    for (const origin of Object.keys(sites)) {
      if (!("advanced" in sites[origin])) continue
      const { advanced: _, ...site } = sites[origin]
      sites[origin] = site
    }
  })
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

/** The wallet page's network choice, resolved the same way the page resolves it. */
async function readNetworkSetting(): Promise<{
  id: string
  name: string
  endpoint: string
  genesis: string | null
}> {
  const network = await readNetwork()
  assertUsable(network)
  if (network.unchecked)
    throw new Error("Silt mainnet was restarted. Open Silt Wallet so it can check the new chain.")
  return network
}

/** Subnet developer mode, the wallet's own setting (Settings → General). */
async function developerMode(): Promise<boolean> {
  const { settings } = await chrome.storage.local.get("settings")
  return (settings as { subnetDeveloperMode?: unknown } | undefined)?.subnetDeveloperMode === true
}

/**
 * Developer calls (4.5.0, W7 DEV-1): only on the Silt testnet, by the wallet's own node's genesis,
 * with Subnet developer mode on and this site's switch on. Never on mainnet or an unknown chain.
 */
async function advancedAllowed(origin: string, net: { genesisHash: string; mainnet: boolean }) {
  if (net.mainnet || net.genesisHash.toLowerCase() !== TESTNET_GENESIS) return false
  if (!(await developerMode())) return false
  return (await readSites())[origin]?.advanced === true
}

/** The network now, and whether it is Silt mainnet: by the setting, or by the genesis Lee signed. */
async function currentNetwork(): Promise<DappNetwork & { mainnet: boolean }> {
  const n = await readNetworkSetting()
  if (!n.endpoint) throw new Error("Silt Wallet has no node set. Choose one in its Settings.")
  if (n.id === "custom" && !n.genesis) throw new Error(NO_GENESIS)
  const [genesisHash, version] = await Promise.all([
    rpc<string>(n.endpoint, "chain_getBlockHash", [0]),
    rpc<{ specVersion: number }>(n.endpoint, "state_getRuntimeVersion"),
  ])
  if (n.genesis && n.genesis.toLowerCase() !== genesisHash.toLowerCase())
    throw new Error("Silt Wallet's node is on another chain than the one pinned in its Settings.")
  const { accepted } = await readStoredNetwork()
  const g = genesisHash.toLowerCase()
  const mainnet =
    n.id === "mainnet" ||
    g === MAINNET_GENESIS ||
    (!!accepted && accepted.genesis.toLowerCase() === g)
  return {
    genesisHash,
    name: n.name,
    endpoint: n.endpoint,
    specVersion: version.specVersion,
    mainnet,
  }
}

export async function networkInfo(): Promise<DappNetwork> {
  const n = await currentNetwork()
  return {
    genesisHash: n.genesisHash,
    name: n.name,
    endpoint: n.endpoint,
    specVersion: n.specVersion,
  }
}

class DappService {
  readonly requests$ = new BehaviorSubject<DappRequestView[]>([])
  #queue: Queued[] = []
  #nextId = 1
  #windowId?: number
  #opening?: Promise<void>
  #listeners = new Set<() => void>()
  /** Each site's open connections, so they can be closed when its access is removed (4.5.1). */
  #ports = new Map<string, Set<() => void>>()

  constructor() {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && [SITES_KEY, NETWORK_KEY, MAINNET_KEY].some((k) => k in changes))
        this.#changed()
      if (area === "local" && "settings" in changes) void clearAdvancedUnlessDeveloper()
      if (area === "local" && ACTIVITY_KEY in changes)
        for (const q of this.#queue) if (q.closed) void this.#follow(q)
    })
    keyringStore.accounts$.subscribe(() => this.#changed())
  }

  #changed() {
    for (const l of this.#listeners) l()
  }

  #publish() {
    this.requests$.next(this.#queue.filter((q) => !q.closed && !q.following).map((q) => q.view))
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
      if (q.closed || q.following) continue
      const error = q.shown
        ? fail("Rejected", "The user closed the request.")
        : fail("Locked", "The wallet stayed locked.")
      if (q.view.kind === "connect") this.#answerConnect(q.view.id, error)
      else if (q.approved || q.last?.status === "submitted") {
        q.closed = true
        this.#publish()
        void this.#follow(q, error)
      } else this.status(q.view.id, { id: q.view.id, status: "rejected", error })
    }
  }

  /**
   * An approved request whose window is gone. The site hears that it was sent, and the rest once
   * Activity knows it. Never an error before that: it could make the site ask for the payment
   * again (W7). `notSent` is what it hears if the wallet never got to sending it.
   */
  async #follow(q: Queued, notSent?: DappError) {
    if (q.view.kind !== "submit") return
    const { id, request } = q.view
    // Only this request's own transaction: the account can have another one waiting (audit SD-2).
    const entry = (await readActivity(request.address)).find((e) => e.request === id)
    if (!this.#queue.includes(q) || q.following) return
    if (!entry) {
      if (notSent && !q.last?.txHash) this.status(id, { id, status: "rejected", error: notSent })
      return
    }
    const txHash = entry.hash
    if (!q.last?.txHash) this.status(id, { id, status: "submitted", txHash })
    if (entry.status === "pending") {
      // Nobody looks for it while no wallet page is open, so this does. Its note says where.
      const sent = await readSent(request.genesisHash.toLowerCase(), request.address)
      if (sent?.hash !== txHash || q.following || !this.#queue.includes(q)) return
      q.following = true
      const range = { first: sent.from, last: sent.until }
      void this.#finish(q, { id, status: "submitted", txHash }, range)
      return
    }
    const { blockHash, blockNumber, fee } = entry
    const known = { id, txHash, blockHash, blockNumber, fee }
    const status = activityStatus(entry)
    if (status === "in-block") this.status(id, { ...known, status: "in-block" })
    else if (status === "failed")
      this.status(id, {
        ...known,
        status: "failed",
        error: fail("ChainError", entry.error ?? "The transaction failed"),
      })
    else if (status === "expired")
      this.status(id, {
        ...known,
        status: "dropped",
        error: fail("Dropped", "It was never included in a block. Nothing was paid."),
      })
  }

  #enqueue(q: Omit<Queued, "shown">) {
    this.#queue.push({ ...q, shown: false })
    this.#publish()
    this.#openWindow().catch((e) => log.error("Silt Wallet: cannot open the request window", e))
  }

  /** Closes every open connection from a site (4.5.1: its Console access was removed). */
  dropOrigin(origin: string) {
    for (const close of [...(this.#ports.get(origin) ?? [])]) close()
    this.#ports.delete(origin)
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
    await assertShareable(accounts)
    const { origin, name } = q.view
    // Console's access may have been removed while the window was open
    if (!(await siteMayConnect(origin))) {
      this.#answerConnect(id, fail("Unauthorized", "Silt Wallet doesn't connect to this site."))
      throw new Error("Silt Wallet no longer has access to this site.")
    }
    await changeSites((sites) => {
      sites[origin] = { origin, name, accounts, connectedAt: Date.now() }
    })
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
    // The window must hear this: it would go on to sign for nobody (audit SD-4).
    if (q?.view.kind !== "submit") throw new Error("This request is gone. Nothing was signed.")
    if (q.following) return
    const status = { ...s, id }
    // The window only says this when the user presses Approve.
    if (status.status === "awaiting-approval") {
      q.approved = true
      // the site was told when it asked
      return
    }
    q.last = status
    const { txHash, blockNumber } = status
    if ((status.status === "in-block" || status.status === "failed") && blockNumber !== undefined) {
      // In a block, but another block can still take its place: "failed" isn't the last word yet.
      q.onStatus?.(
        status.status === "in-block"
          ? status
          : { id, status: "submitted", txHash, blockHash: status.blockHash, blockNumber }
      )
      q.following = true
      this.#publish()
      void this.#finish(q, status, around(blockNumber))
      return
    }
    q.onStatus?.(status)
    if (TERMINAL.includes(status.status)) this.#remove(id)
  }

  /** The last word on a transaction comes from the final chain only (audit SD-1). */
  async #finish(q: Queued, status: TxStatus, range: Range) {
    // Whether the site has heard in-block: from the window, or below as soon as it is seen.
    let told = q.last?.status === "in-block"
    const found =
      q.view.kind === "submit" && status.txHash
        ? await followToFinal({
            genesis: q.view.request.genesisHash,
            txHash: status.txHash,
            range,
            isWanted: () => !q.left,
            // With its window closed, nobody else tells the site it is in a block (4.4.3).
            onSeen: (outcome) => {
              if (told) return
              told = true
              q.onStatus?.({
                id: status.id,
                txHash: status.txHash,
                status: "in-block",
                blockHash: outcome.blockHash,
                blockNumber: outcome.blockNumber,
                fee: outcome.fee?.toString(),
                events: pageEvents(outcome),
              })
            },
          })
        : undefined
    this.#remove(q.view.id)
    if (found === "absent")
      q.onStatus?.({
        id: status.id,
        txHash: status.txHash,
        status: "dropped",
        error: fail("Dropped", "It isn't in any block of the final chain. Nothing was paid."),
      })
    else if (found) {
      const { outcome } = found
      const last = {
        id: status.id,
        txHash: status.txHash,
        blockHash: outcome.blockHash,
        blockNumber: outcome.blockNumber,
        fee: outcome.fee?.toString(),
        events: pageEvents(outcome),
      }
      // With its window closed, nobody saw it in a block before.
      if (outcome.ok && !told) q.onStatus?.({ ...last, status: "in-block" })
      q.onStatus?.(
        outcome.ok
          ? { ...last, status: "final" }
          : {
              ...last,
              status: "failed",
              error: fail("ChainError", outcome.error ?? "The transaction failed"),
            }
      )
    }
  }

  /** A content-script port from a website tab. */
  handlePort(port: chrome.runtime.Port) {
    const sender = port.sender
    const url = sender?.url ? new URL(sender.url) : undefined
    const origin = sender?.origin ?? url?.origin ?? ""
    const fromTab =
      port.name === DAPP_PORT &&
      sender?.id === chrome.runtime.id &&
      !!sender.tab &&
      sender.frameId === 0
    // Silt Console (4.5.1) only while its site access is granted, checked as the port opens.
    const trusted: Promise<boolean> = fromTab ? siteMayConnect(origin) : Promise.resolve(false)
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

    const gone = () => {
      if (!alive && !subs.size && !mine.size) return
      alive = false
      for (const off of subs.values()) off()
      subs.clear()
      // Requests the user hasn't acted on go away with the tab.
      for (const id of mine) {
        const q = this.#queue.find((x) => x.view.id === id)
        if (!q) continue
        q.left = true
        if (q.closed || (!q.approved && q.last?.status !== "submitted")) this.#remove(id)
      }
      mine.clear()
      this.#ports.get(origin)?.delete(close)
    }
    // Access removed: the page's bridge hears the disconnect, and its open requests end as Dropped.
    const close = () => {
      gone()
      try {
        port.disconnect()
      } catch {}
    }
    if (fromTab) {
      const set = this.#ports.get(origin) ?? new Set()
      set.add(close)
      this.#ports.set(origin, set)
    }
    port.onDisconnect.addListener(gone)

    const connected = async () => (await readSites())[origin] !== undefined

    port.onMessage.addListener(async (msg: { id: number; method: string; params?: unknown }) => {
      const { id, method, params } = msg ?? {}
      if (typeof id !== "number") return
      if (!(await trusted))
        return error(id, fail("Unauthorized", "Silt Wallet doesn't connect to this site."))
      try {
        switch (method) {
          case "enable": {
            // connected, but the user has since taken its accounts away: it may ask again
            if ((await accountsFor(origin))?.length) return reply(id, true)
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
          case "capabilities": {
            if (!(await connected())) return error(id, fail("Unauthorized", "Not connected."))
            const n = await currentNetwork()
            const caps: DappCapabilities = {
              network: { genesisHash: n.genesisHash, name: n.name },
              specVersion: n.specVersion,
              advanced: await advancedAllowed(origin, n),
              calls: await signableCalls(n, dappCallNames()),
            }
            return reply(id, caps)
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
    // never the same twice: Activity remembers it, and this counter starts again with the browser
    const id = `s${this.#nextId++}-${crypto.randomUUID()}`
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
    // a developer call (4.5.0): checked below against the chain's own types, testnet only
    const advanced = request.advanced === true
    if (advanced && !isCall(request.call))
      return refuse("BadArgs", "The site's call isn't in the form Silt Wallet reads.")
    if (!advanced && !isDappCall(request.call))
      return refuse(
        "UnsupportedCall",
        `Silt Wallet doesn't sign ${String(request.call?.pallet)}.${String(request.call?.method)} for websites.`
      )
    // A subnet's owner hotkey runs on a server: never the signing account (4.4.3, Lee Dec 18 2026).
    // Compared as accounts, so the same one written as 0x… or silt_… is refused too (W7 W443-1).
    const { pallet, method, args } = request.call
    if (
      pallet === "SubtensorModule" &&
      method === "register_network" &&
      sameAccount(args.hotkey, request.address)
    )
      return refuse("BadArgs", HOTKEY_TEXT.same)
    if (
      pallet === "Staking" &&
      (method === "set_payee" || method === "bond") &&
      !sitePayeeAllowed(args.payee)
    )
      return refuse("BadArgs", SITE_PAYEE_TEXT)
    let network: Awaited<ReturnType<typeof currentNetwork>>
    try {
      network = await currentNetwork()
    } catch (e) {
      return refuse("WrongNetwork", e instanceof Error ? e.message : String(e))
    }
    if (String(request.genesisHash).toLowerCase() !== network.genesisHash.toLowerCase())
      return refuse(
        "WrongNetwork",
        `Silt Wallet is on ${network.name} (${network.genesisHash.slice(0, 10)}…).`
      )
    if (advanced) {
      // Testnet genesis, Subnet developer mode and this site's switch: otherwise refused before
      // any window, in plain words that don't say how to turn it on (W7 DEV-1).
      if (!(await advancedAllowed(origin, network)))
        return refuse("AdvancedNotAllowed", ADVANCED_NOT_ALLOWED)
      try {
        const registry = await registryOn(
          network.endpoint,
          network.genesisHash,
          network.specVersion
        )
        const why = advancedRefusal(registry, request.call)
        if (why) return refuse("UnsupportedCall", why)
      } catch (e) {
        return refuse("ChainError", e instanceof Error ? e.message : String(e))
      }
    } else {
      // On mainnet, only a call whose shape W7 reviewed (W45-2): an upgrade can't change it unseen.
      const name = `${pallet}.${method}`
      try {
        if (!(await signableCalls(network, [name])).includes(name))
          return refuse("UnsupportedCall", CHANGED_CALL_TEXT)
      } catch (e) {
        return refuse("ChainError", e instanceof Error ? e.message : String(e))
      }
    }

    mine.add(id)
    const memo = typeof request.memo === "string" ? request.memo.slice(0, 200) : undefined
    this.#enqueue({
      view: {
        id,
        origin,
        name: origin,
        kind: "submit",
        // the spec checked above, whatever the page sent: signing refuses on another (W45-3)
        request: { ...request, memo, checkedSpec: network.specVersion, advanced },
      },
      port,
      onStatus: emit,
    })
    emit({ id, status: "awaiting-approval" })
  }
}

export const dappService = new DappService()
