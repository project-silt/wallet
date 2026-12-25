// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 tier 1, F2 (W7 F2-2): a review of burned_register reads the subnet's price (Burn and
// MaxBurn) from the network it is on: it waits for the read, stops when it can't be read, and
// stops reading once it is being sent or the wallet moves to another network. The real hook and
// price reader; the chain, the background, the describer and the browser's storage are stand-ins.
// The harness is useSiltReview.test.tsx's, with a describer that shows what price it was given.
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import type { TxOutcome } from "./chain/client"
import type { SiltDraft } from "./useSiltReview"

const siltSign = vi.fn(async () => ({ signature: "0x01" }))
vi.mock("../api", () => ({ api: { siltSign } }))

let nonce = 0
const prepareTx = vi.fn(async (client: Fake, signer: string, call: unknown) => ({
  call: new Uint8Array(),
  callHex: JSON.stringify(call),
  payload: new Uint8Array([1]),
  extra: new Uint8Array(),
  era: { period: 64, current: client.best },
  nonce: nonce++,
  fee: 5n,
  signer,
  genesis: client.genesis,
}))
vi.mock("./chain/tx", () => ({
  prepareTx,
  // the bytes carry the nonce, as the real ones do
  assembleTx: async (_: unknown, tx: { nonce: number }) => [
    new Uint8Array([7, tx.nonce]),
    new Uint8Array([9, tx.nonce]),
  ],
  assembleLegacyTx: vi.fn(),
  feeShortfall: (free: bigint, fee: bigint) => (free < fee ? fee - free : 0n),
}))
let known = true
/** what the wallet found about the recipient, when a test says so */
let standing: string | undefined
const assertRecipientsCleared = vi.fn(async () => {})
vi.mock("./chain/recipients", async (original) => ({
  ...(await original<object>()),
  assertRecipientsCleared,
  destinationsOf: (decoded: { to: string }) => [decoded.to],
  standings: async (_: unknown, to: string[]) =>
    Object.fromEntries(to.map((d) => [d, standing ?? (known ? "known" : "unknown")])),
}))
const validatorLabels = vi.fn(async (): Promise<Record<string, string>> => ({}))
vi.mock("./chain/validatorNames", () => ({ validatorLabels }))
type Price = { netuid: number; burn: bigint; maxBurn: bigint }
vi.mock("./chain/describe", () => ({
  // as the real one: no price, no review (tier1F2450.test.ts tests that part)
  describeCall: (_: unknown, ctx: { neuronBurn?: Price }) => ({
    title: ctx.neuronBurn ? `Burn ${ctx.neuronBurn.burn}` : "Unknown",
    lines: [],
    notes: [],
    known: !!ctx.neuronBurn,
    spendSilt: ctx.neuronBurn?.burn ?? 0n,
  }),
  transferOf: () => undefined,
}))

const ACCOUNT = { address: "5me", type: "keypair", curve: "silt-mldsa65", name: "Me" }
class Fake {
  best = 100
  finalized = 98
  /** extrinsics by block */
  blocks: Record<number, string[]> = {}
  submitted: Uint8Array[] = []
  submitAndWatch = vi.fn(
    async (
      xt: Uint8Array,
      hash: Uint8Array,
      o: { onSubmitted?: () => void }
    ): Promise<TxOutcome> => {
      this.submitted.push(xt)
      o.onSubmitted?.()
      return this.land(xt, hash)
    }
  )
  core = { eraBirth: (_: number, best: number) => best }
  genesis: string
  constructor(genesis: string) {
    this.genesis = genesis
  }
  land(xt: Uint8Array, hash: Uint8Array): TxOutcome {
    const hex = (b: Uint8Array) => `0x${Buffer.from(b).toString("hex")}` as const
    this.best++
    this.blocks[this.best] = [hex(xt)]
    return {
      hash: hex(hash),
      blockHash: "0xb" as const,
      blockNumber: this.best,
      ok: true,
      events: [],
    }
  }
  /** Burn and MaxBurn on subnet 8, or an Error while they can't be read */
  burn: { Burn: bigint; MaxBurn: bigint } | Error = { Burn: 3n, MaxBurn: 50n }
  reads = 0
  storageOrDefault = vi.fn(async (_p: string, item: "Burn" | "MaxBurn", [netuid]: number[]) => {
    this.reads++
    if (this.burn instanceof Error) throw this.burn
    return netuid === 8 ? this.burn[item] : null
  })
  genesisHash = async () => this.genesis
  bestNumber = async () => this.best
  finalizedNumber = async () => this.finalized
  runtime = async () => ({
    decodeCall: () => JSON.parse(prepareTx.mock.lastCall?.[2] as string),
  })
  offers: unknown[] | Error = []
  runtimeApi = async () => {
    if (this.offers instanceof Error) throw this.offers
    return this.offers
  }
  call = async (method: string, [a]: [number | string]) =>
    method === "chain_getBlockHash"
      ? `0x${a}`
      : { block: { extrinsics: this.blocks[Number(String(a).slice(2))] ?? [] } }
  outcomeIn = async (blockHash: string, _: string, hash: string) => ({
    hash,
    blockHash,
    blockNumber: Number(blockHash.slice(2)),
    ok: true,
    events: [],
  })
}

const A = { id: "testnet", name: "Net A", endpoint: "wss://a", genesis: "0xa" }
const B = { id: "custom", name: "Net B", endpoint: "wss://b", genesis: "0xb" }
let wallet: { client: Fake | undefined; network: typeof A }
const accounts = [ACCOUNT]
const none = { data: undefined }
let price: { data?: { cost: bigint }; isError?: boolean } = none
const balance = { data: { free: 100n } }
vi.mock("./hooks", () => ({
  holdNetwork: () => () => {},
  useAccounts: () => accounts,
  useBalance: () => balance,
  useClient: () => ({ data: wallet.client }),
  useNetwork: () => wallet.network,
  useLegacySigning: () => none,
  useChainInfo: () => none,
  useMarketRules: () => none,
  useRegistration: () => price,
  useStakingChain: () => none,
  useSubnets: () => none,
}))
const { useSiltReview } = await import("./useSiltReview")

let store: Record<string, unknown>
let writes: (value: Record<string, unknown>) => void
const draft = (to = "5you"): SiltDraft => ({
  address: ACCOUNT.address,
  // a string: the stand-in decodes it back
  call: JSON.stringify({ to }) as never,
  summary: "Send",
})
const open = (d: SiltDraft | undefined = draft()) =>
  renderHook(({ d }) => useSiltReview(d), { initialProps: { d } as { d: SiltDraft | undefined } })
const ready = (h: ReturnType<typeof open>) =>
  waitFor(() => expect(h.result.current.canSubmit).toBe(true))
const look = () => act(() => vi.advanceTimersByTimeAsync(7_000))

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  store = {}
  writes = () => {}
  nonce = 0
  known = true
  standing = undefined
  price = none
  wallet = { client: new Fake("0xa"), network: A }
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: async (k: string) => structuredClone({ [k]: store[k] }),
        set: async (v: Record<string, unknown>) => {
          writes(v)
          Object.assign(store, structuredClone(v))
        },
      },
    },
  })
  let last: Promise<unknown> = Promise.resolve()
  Object.defineProperty(navigator, "locks", {
    configurable: true,
    value: {
      request: (_: string, f: () => Promise<unknown>) => {
        const run = last.then(f)
        last = run.catch(() => {})
        return run
      },
    },
  })
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})
const client = () => wallet.client as Fake

const register = (netuid = 8) => ({
  ...draft(),
  call: JSON.stringify({
    to: "5you",
    call_module: "SubtensorModule",
    call_function: "burned_register",
    call_args: [
      { name: "netuid", type: "", value: netuid },
      { name: "hotkey", type: "", value: "5hot" },
    ],
  }) as never,
})

test("it waits for the subnet's price, then shows the one read from this network", async () => {
  const c = client()
  let release = () => {}
  const gate = new Promise<void>((r) => {
    release = r
  })
  c.storageOrDefault.mockImplementation(async (_p, item) => {
    await gate
    return (c.burn as { Burn: bigint; MaxBurn: bigint })[item]
  })
  const h = open(register())
  await look()
  expect(h.result.current).toMatchObject({ canSubmit: false, description: undefined })
  release()
  await ready(h)
  expect(h.result.current.description).toMatchObject({ title: "Burn 3", spendSilt: 3n })
})

test("a price that can't be read stops it, with the reason; read again, it can go on", async () => {
  const c = client()
  c.burn = new Error("connection closed")
  const h = open(register())
  await waitFor(() =>
    expect(h.result.current.blocked).toBe(
      "The wallet can't read what registering on this subnet costs right now, so it won't sign it."
    )
  )
  expect(h.result.current.canSubmit).toBe(false)
  c.burn = { Burn: 4n, MaxBurn: 50n }
  await look()
  await ready(h)
  expect(h.result.current.description?.title).toBe("Burn 4")
  // a subnet with no price at all is the same stop
  const none = open(register(9))
  await waitFor(() => expect(none.result.current.blocked).toMatch(/registering on this subnet/))
})

test("the price follows the chain while the review is open", async () => {
  const c = client()
  const h = open(register())
  await ready(h)
  c.burn = { Burn: 6n, MaxBurn: 50n }
  await look()
  expect(h.result.current.description?.title).toBe("Burn 6")
})

test("once it is being sent, the price is no longer read", async () => {
  const c = client()
  let finish = () => {}
  c.submitAndWatch.mockImplementationOnce((xt, hash) => {
    c.submitted.push(xt)
    return new Promise((resolve) => {
      finish = () => resolve(c.land(xt, hash))
    })
  })
  const h = open(register())
  await ready(h)
  let sent: Promise<unknown> = Promise.resolve()
  await act(async () => {
    sent = h.result.current.submit()
  })
  await waitFor(() => expect(c.submitted).toHaveLength(1))
  const before = c.reads
  c.burn = { Burn: 9n, MaxBurn: 50n }
  await look()
  await look()
  expect(c.reads).toBe(before)
  expect(h.result.current.description?.title).toBe("Burn 3")
  finish()
  expect(await act(() => sent)).toMatchObject({ status: "in-block" })
})

test("after a move to another network, nothing is read there and it stays stopped", async () => {
  const a = client()
  const h = open(register())
  await ready(h)
  const before = a.reads
  const b = new Fake("0xb")
  b.burn = { Burn: 1n, MaxBurn: 1n }
  wallet = { client: b, network: B }
  h.rerender({ d: register() })
  await look()
  await look()
  expect(h.result.current.blocked).toMatch("another network")
  expect(h.result.current.canSubmit).toBe(false)
  expect(b.reads).toBe(0)
  expect(a.reads).toBe(before)
  expect(h.result.current.description?.title).toBe("Burn 3")
})

test("calls that aren't burned_register read no price", async () => {
  const c = client()
  const h = open()
  await look()
  await look()
  expect(c.reads).toBe(0)
  expect(h.result.current.blocked ?? "").not.toMatch(/registering on this subnet/)
})
