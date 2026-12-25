// SPDX-License-Identifier: GPL-3.0-or-later
// Minimal Silt v2 JSON-RPC client. It depends only on a WebSocket and bittensor-core, so the
// same file runs in the extension and in Node (rehearsal fixtures).
import type { SiltCore } from "../../../common/siltCore"

type Runtime = InstanceType<SiltCore["Runtime"]>
type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void }

export const toHex = (bytes: Uint8Array): `0x${string}` =>
  `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`

export const fromHex = (value: string): Uint8Array => {
  const clean = value.startsWith("0x") ? value.slice(2) : value
  if (clean.length % 2 || /[^0-9a-f]/i.test(clean)) throw new Error("Invalid hex")
  return Uint8Array.from(clean.match(/../g) ?? [], (b) => Number.parseInt(b, 16))
}

export const concatBytes = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}

/** SCALE compact-length prefix, used to unwrap Option<OpaqueMetadata>. */
const compactLength = (bytes: Uint8Array): [number, number] => {
  const mode = bytes[0] & 3
  if (mode === 0) return [bytes[0] >> 2, 1]
  if (mode === 1) return [(bytes[0] | (bytes[1] << 8)) >> 2, 2]
  if (mode === 2)
    return [(bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24)) >>> 2, 4]
  throw new Error("Unexpected metadata length")
}

export type TxOutcome = {
  hash: `0x${string}`
  blockHash: `0x${string}`
  blockNumber: number
  ok: boolean
  error?: string
  /** actual fee charged, from TransactionPayment.TransactionFeePaid */
  fee?: bigint
  events: { pallet: string; name: string; fields: unknown }[]
}

/** The node answered a request with an error, as opposed to not answering. */
export class NodeError extends Error {
  readonly code: number
  constructor(message: string, code: number) {
    super(message)
    this.code = code
  }
}

/** Reads are of the newest block, or of the one with this hash. */
const optional = (at: string | undefined) => (at ? [at] : [])

export class SiltClient {
  readonly endpoint: string
  readonly core: SiltCore
  private ws?: WebSocket
  private opening?: Promise<WebSocket>
  private nextId = 1
  private pending = new Map<number, Pending>()
  private subscriptions = new Map<string, (value: unknown) => void>()
  private runtimeCache?: { spec: number; rt: Promise<Runtime> }
  /** RFC-78 metadata digest per spec version, from the same bytes the Runtime decodes. */
  private digests = new Map<number, Uint8Array>()
  private genesisCache?: `0x${string}`

  constructor(endpoint: string, core: SiltCore) {
    this.endpoint = endpoint
    this.core = core
  }

  private open(): Promise<WebSocket> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return Promise.resolve(this.ws)
    this.opening ??= new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(this.endpoint)
      const timer = setTimeout(() => {
        ws.close()
        reject(new Error(`No answer from ${this.endpoint}`))
      }, 8000)
      ws.onopen = async () => {
        // The server may have changed behind the same address while we were away (audit MC-5).
        // The timer keeps running until it answers, so a silent server can't hang us (MC-L1).
        const now = await this.send<`0x${string}`>(ws, "chain_getBlockHash", [0]).catch(
          () => undefined
        )
        clearTimeout(timer)
        if (!now || (this.genesisCache && now !== this.genesisCache)) {
          ws.close()
          reject(new Error(now ? "This node is now on another chain" : "Connection closed"))
          return
        }
        this.genesisCache = now
        this.ws = ws
        resolve(ws)
      }
      ws.onerror = () => {
        clearTimeout(timer)
        reject(new Error(`Cannot reach ${this.endpoint}`))
      }
      ws.onclose = () => {
        this.ws = undefined
        this.opening = undefined
        for (const p of this.pending.values()) p.reject(new Error("Connection closed"))
        this.pending.clear()
      }
      ws.onmessage = (event) => this.onMessage(String(event.data))
    }).finally(() => {
      if (!this.ws) this.opening = undefined
    })
    return this.opening
  }

  private onMessage(text: string) {
    const msg = JSON.parse(text)
    if (typeof msg.id === "number" && this.pending.has(msg.id)) {
      const p = this.pending.get(msg.id)!
      this.pending.delete(msg.id)
      if (msg.error)
        p.reject(
          new NodeError(
            [msg.error.message, msg.error.data].filter(Boolean).join(": "),
            Number(msg.error.code)
          )
        )
      else p.resolve(msg.result)
    } else if (msg.params?.subscription) {
      this.subscriptions.get(String(msg.params.subscription))?.(msg.params.result)
    }
  }

  async call<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
    return this.send<T>(await this.open(), method, params)
  }

  private send<T>(ws: WebSocket, method: string, params: unknown[]): Promise<T> {
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
      ws.send(JSON.stringify({ id, jsonrpc: "2.0", method, params }))
    })
  }

  close() {
    this.ws?.close()
  }

  async genesisHash(): Promise<`0x${string}`> {
    this.genesisCache ??= await this.call<`0x${string}`>("chain_getBlockHash", [0])
    return this.genesisCache
  }

  /**
   * The decoded runtime metadata for the node's current spec. Loaded once per spec and shared by
   * concurrent callers. An old Runtime is not freed: an in-flight call may still hold it.
   */
  async runtime(): Promise<Runtime> {
    const version = await this.call<{
      specVersion: number
      transactionVersion: number
      specName: string
    }>("state_getRuntimeVersion")
    if (this.runtimeCache?.spec !== version.specVersion) {
      const rt = this.loadRuntime(version.specVersion, version.transactionVersion, version.specName)
      this.runtimeCache = { spec: version.specVersion, rt }
      rt.catch(() => {
        if (this.runtimeCache?.rt === rt) this.runtimeCache = undefined
      })
    }
    return this.runtimeCache.rt
  }

  /**
   * The RFC-78 digest of the metadata this client decodes with, for the `CheckMetadataHash`
   * extension (mode 1). The runtime compares it with the digest compiled into it, so a node
   * that serves altered metadata (to make a preview lie) gets every transaction refused.
   */
  async metadataHash(): Promise<Uint8Array> {
    await this.runtime()
    const digest = this.digests.get(this.runtimeCache?.spec ?? -1)
    if (!digest) throw new Error("No metadata digest for this runtime")
    return digest
  }

  private async loadRuntime(spec: number, txVersion: number, specName: string): Promise<Runtime> {
    const raw = fromHex(
      await this.call<string>("state_call", ["Metadata_metadata_at_version", "0x0f000000"])
    )
    if (raw[0] !== 1) throw new Error("The node does not serve metadata v15")
    const [, skip] = compactLength(raw.subarray(1))
    const metadata = raw.subarray(1 + skip)
    // SS58 42, 9 decimals, SILT: the values the runtime build passes to enable_metadata_hash.
    this.digests.set(spec, this.core.metadataDigest(metadata, spec, specName, 42, 9, "SILT"))
    return new this.core.Runtime(metadata, spec, txVersion, 42)
  }

  async bestNumber(): Promise<number> {
    const header = await this.call<{ number: string }>("chain_getHeader")
    return Number.parseInt(header.number, 16)
  }

  async finalizedNumber(): Promise<number> {
    const hash = await this.call<string>("chain_getFinalizedHead")
    const header = await this.call<{ number: string }>("chain_getHeader", [hash])
    return Number.parseInt(header.number, 16)
  }

  /** Read one storage value, decoded. Returns null when the key is empty. */
  async storage<T = unknown>(
    pallet: string,
    item: string,
    params: unknown[] = [],
    at?: string
  ): Promise<T | null> {
    const rt = await this.runtime()
    const key = rt.storageKey(pallet, item, params)
    const raw = await this.call<string | null>("state_getStorage", [toHex(key), ...optional(at)])
    const entry = rt.storageEntry(pallet, item) as { valueType: string; default?: unknown }
    if (raw === null) return null
    return rt.decode(entry.valueType, fromHex(raw)) as T
  }

  /**
   * Read one storage value the way the runtime does: an empty key of a `ValueQuery` item
   * (metadata modifier "Default") is its default value, not null. Genesis leaves many such
   * items unwritten, for example `AdminUtils.HashedAccountsEnabled`, which defaults to true.
   */
  async storageOrDefault<T = unknown>(
    pallet: string,
    item: string,
    params: unknown[] = []
  ): Promise<T | null> {
    const value = await this.storage<T>(pallet, item, params)
    if (value !== null) return value
    const rt = await this.runtime()
    const entry = rt.storageEntry(pallet, item) as {
      valueType: string
      modifier?: string
      defaultBytes?: Record<string, number> | number[]
    }
    if (entry.modifier !== "Default" || !entry.defaultBytes) return null
    return rt.decode(entry.valueType, Uint8Array.from(Object.values(entry.defaultBytes))) as T
  }

  /** All entries of a map under a partial key, as [keyParams, value] pairs. */
  async storageMap<T = unknown>(
    pallet: string,
    item: string,
    prefixParams: unknown[] = [],
    at?: string
  ): Promise<[unknown[], T][]> {
    const rt = await this.runtime()
    const prefix = toHex(
      prefixParams.length
        ? rt.storageKey(pallet, item, prefixParams)
        : rt.storagePrefix(pallet, item)
    )
    const keys: string[] = []
    let start: string | null = null
    for (;;) {
      const page: string[] = await this.call<string[]>("state_getKeysPaged", [
        prefix,
        500,
        start,
        ...optional(at),
      ])
      keys.push(...page)
      if (page.length < 500) break
      start = page[page.length - 1]
    }
    if (!keys.length) return []
    const changes = await this.call<{ changes: [string, string | null][] }[]>(
      "state_queryStorageAt",
      [keys, ...optional(at)]
    )
    const pairs = changes[0]?.changes ?? []
    const decoded = rt.decodeMapPairs(
      pallet,
      item,
      pairs.map(([k]) => fromHex(k)),
      pairs.map(([, v]) => (v ? fromHex(v) : new Uint8Array())),
      prefixParams.length
    ) as [unknown[], T][]
    return decoded
  }

  async constant<T = unknown>(pallet: string, name: string): Promise<T> {
    return (await this.runtime()).constant(pallet, name) as T
  }

  /** Call a runtime API method by name; arguments in declaration order. */
  async runtimeApi<T = unknown>(
    api: string,
    method: string,
    args: unknown[] = [],
    at?: string
  ): Promise<T> {
    const rt = await this.runtime()
    const spec = (
      rt.runtimeApiMap() as Record<
        string,
        Record<string, { inputs: [string, string][]; output: string }>
      >
    )[api]?.[method]
    if (!spec) throw new Error(`The node has no ${api}.${method}`)
    const input = concatBytes(...spec.inputs.map(([, type], i) => rt.encode(type, args[i])))
    const out = await this.call<string>("state_call", [
      `${api}_${method}`,
      toHex(input),
      ...optional(at),
    ])
    return rt.decode(spec.output, fromHex(out)) as T
  }

  async nonce(address: string): Promise<number> {
    return Number(await this.call<number>("system_accountNextIndex", [address]))
  }

  /** Submit a signed extrinsic and wait until it is in a block; report success from events. */
  async submitAndWatch(
    xt: Uint8Array,
    xtHash: Uint8Array,
    opts: { waitFinalized?: boolean; timeoutMs?: number; onSubmitted?: () => void } = {}
  ): Promise<TxOutcome> {
    const subId = await this.call<string>("author_submitAndWatchExtrinsic", [toHex(xt)])
    opts.onSubmitted?.()
    const blockHash = await new Promise<`0x${string}`>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("The transaction was not included in time")),
        opts.timeoutMs ?? 90_000
      )
      this.subscriptions.set(String(subId), (status) => {
        const s = status as Record<string, string> | string
        if (typeof s === "object" && s) {
          const done = opts.waitFinalized ? s.finalized : (s.inBlock ?? s.finalized)
          if (done) {
            clearTimeout(timer)
            resolve(done as `0x${string}`)
          } else if (
            s.invalid !== undefined ||
            s.dropped !== undefined ||
            s.usurped !== undefined
          ) {
            clearTimeout(timer)
            reject(new Error("The node dropped the transaction"))
          }
        } else if (s === "invalid" || s === "dropped") {
          clearTimeout(timer)
          reject(new Error("The node rejected the transaction"))
        }
      })
    }).finally(() => {
      this.subscriptions.delete(String(subId))
      this.call("author_unwatchExtrinsic", [subId]).catch(() => {})
    })
    return this.outcomeIn(blockHash, toHex(xt), toHex(xtHash))
  }

  /** What happened to a transaction in one block, by its own events. Rejects if they don't say. */
  async outcomeIn(
    blockHash: `0x${string}`,
    xtHex: `0x${string}`,
    hash: `0x${string}`
  ): Promise<TxOutcome> {
    const rt = await this.runtime()
    const block = await this.call<{ block: { header: { number: string }; extrinsics: string[] } }>(
      "chain_getBlock",
      [blockHash]
    )
    const index = block.block.extrinsics.indexOf(xtHex)
    if (index < 0) throw new Error("The transaction isn't in this block")
    const eventsKey = toHex(rt.storageKey("System", "Events", []))
    const rawEvents = await this.call<string>("state_getStorage", [eventsKey, blockHash])
    const entry = rt.storageEntry("System", "Events") as { valueType: string }
    const all = (rawEvents ? rt.decode(entry.valueType, fromHex(rawEvents)) : []) as {
      phase: string
      extrinsic_idx: number | null
      module_id: string
      event_id: string
      attributes: unknown
    }[]
    const events = all
      .filter((e) => e.phase === "ApplyExtrinsic" && Number(e.extrinsic_idx) === index)
      .map((e) => ({ pallet: e.module_id, name: e.event_id, fields: e.attributes }))
    const failed = events.find((e) => e.pallet === "System" && e.name === "ExtrinsicFailed")
    // Success is only what the chain itself says. Missing events say nothing (audit RS-5).
    if (!failed && !events.some((e) => e.pallet === "System" && e.name === "ExtrinsicSuccess"))
      throw new Error("The transaction's events can't be read")
    const feeEvent = events.find((e) => e.name === "TransactionFeePaid")?.fields as
      | { actual_fee?: unknown }
      | undefined
    return {
      hash,
      fee: feeEvent?.actual_fee !== undefined ? BigInt(String(feeEvent.actual_fee)) : undefined,
      blockHash,
      blockNumber: Number.parseInt(block.block.header.number, 16),
      ok: !failed,
      error: failed && describeDispatchError(rt, failed.fields),
      events,
    }
  }
}

/** Turn a DispatchError into the chain's own explanation and the error's name, where possible. */
export function describeDispatchError(rt: Runtime, fields: unknown): string {
  try {
    const f = fields as Record<string, unknown>
    const err = (f?.dispatch_error ?? f) as Record<string, unknown>
    const mod = (err?.Module ?? err?.module) as
      | { index: number; error: string | number[] | Uint8Array }
      | undefined
    if (mod) {
      const bytes =
        typeof mod.error === "string" ? fromHex(mod.error) : Uint8Array.from(mod.error as number[])
      const [name, docs] = rt.moduleError(Number(mod.index), bytes[0]) as [string, string[]]
      const text = docs.join(" ").trim()
      return text ? `${text} (${name})` : name
    }
    return JSON.stringify(err, (_k, v) => (typeof v === "bigint" ? v.toString() : v))
  } catch {
    return "The transaction failed"
  }
}
