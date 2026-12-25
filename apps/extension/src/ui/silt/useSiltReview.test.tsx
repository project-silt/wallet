// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// One payment per review (audit UR-1) on the network it was opened on (UR-2). The real hook,
// submit and settings code; the chain, the background and the browser's storage are stand-ins.
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { NodeError, type TxOutcome } from "./chain/client"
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
vi.mock("./chain/describe", () => ({
  describeCall: (_: unknown, ctx: { exact?: boolean; validators?: Record<string, string> }) => ({
    title: ctx.exact ? "5validator" : (ctx.validators?.["5validator"] ?? "Send"),
    lines: [],
    notes: [],
    known: true,
    spendSilt: 0n,
  }),
  transferOf: () => ({ value: "5", to: "5other" }),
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

test("a timeout after the node accepted it: the result is looked up, and it is paid once", async () => {
  const c = client()
  c.submitAndWatch.mockImplementationOnce(async (xt, _hash, o) => {
    c.submitted.push(xt)
    o.onSubmitted?.()
    throw new Error("The transaction was not included in time")
  })
  const h = open()
  await ready(h)
  const sent = await act(() => h.result.current.submit())
  expect(sent.status).toBe("unknown")
  expect(h.result.current).toMatchObject({ canSubmit: false, canStartAgain: false })
  await act(() => expect(h.result.current.submit()).rejects.toThrow("already sent once"))
  act(() => h.result.current.startAgain())
  await look()
  expect(h.result.current.result?.status).toBe("unknown")
  // the same bytes land later
  c.land(c.submitted[0], new Uint8Array([9, 0]))
  await look()
  expect(h.result.current.result?.status).toBe("in-block")
  expect(h.result.current.canStartAgain).toBe(true)
  expect(c.submitted).toHaveLength(1)
  expect(siltSign).toHaveBeenCalledTimes(1)
})

test("closing the wallet after sending and opening it again: no second payment until it settles", async () => {
  const c = client()
  c.submitAndWatch.mockRejectedValueOnce(new Error("Connection closed"))
  const first = open()
  await ready(first)
  expect((await act(() => first.result.current.submit())).status).toBe("unknown")
  first.unmount()
  const again = open()
  await waitFor(() => expect(again.result.current.blocked).toMatch("still being confirmed"))
  expect(again.result.current.canSubmit).toBe(false)
  await look()
  expect(again.result.current.canSubmit).toBe(false)
  c.land(new Uint8Array([7, 0]), new Uint8Array([9, 0]))
  await look()
  await ready(again)
  expect(siltSign).toHaveBeenCalledTimes(1)
})

test("two open pages that are both ready: one payment", async () => {
  const c = client()
  c.submitAndWatch.mockImplementation(async (xt) => {
    c.submitted.push(xt)
    throw new Error("Connection closed")
  })
  const one = open()
  const two = open()
  await ready(one)
  await ready(two)
  const both = await act(() =>
    Promise.allSettled([one.result.current.submit(), two.result.current.submit()])
  )
  expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"])
  expect(c.submitted).toHaveLength(1)
})

test("its time runs out unseen: expired, and only then can it start again", async () => {
  const c = client()
  c.submitAndWatch.mockRejectedValueOnce(new Error("Connection closed"))
  const h = open()
  await ready(h)
  await act(() => h.result.current.submit())
  c.best = 170
  c.finalized = 163
  await look()
  expect(h.result.current.result?.status).toBe("unknown")
  c.finalized = 164
  await look()
  expect(h.result.current.result?.status).toBe("expired")
  act(() => h.result.current.startAgain())
  await ready(h)
})

test("a block that can't be read is never taken for an empty one", async () => {
  const c = client()
  c.submitAndWatch.mockRejectedValueOnce(new Error("Connection closed"))
  const h = open()
  await ready(h)
  await act(() => h.result.current.submit())
  c.best = 170
  c.finalized = 170
  c.call = async () => null as never
  await look()
  expect(h.result.current.result?.status).toBe("unknown")
})

test("a double click sends once", async () => {
  const h = open()
  await ready(h)
  const { submit } = h.result.current
  const [a, b] = await act(() => Promise.allSettled([submit(), submit()]))
  expect([a.status, b.status]).toEqual(["fulfilled", "rejected"])
  expect(client().submitted).toHaveLength(1)
})

test("after a success it can't be sent again, and nothing is prepared by itself", async () => {
  const h = open()
  await ready(h)
  expect((await act(() => h.result.current.submit())).status).toBe("in-block")
  await look()
  expect(h.result.current.canSubmit).toBe(false)
  await act(() => expect(h.result.current.submit()).rejects.toThrow("already sent once"))
  h.rerender({ d: draft("5other") })
  await look()
  expect(prepareTx).toHaveBeenCalledTimes(1)
  expect(client().submitted).toHaveLength(1)
})

test("turned down by the node: an error, and starting again repeats the recipient check", async () => {
  known = false
  client().submitAndWatch.mockRejectedValueOnce(new NodeError("Invalid Transaction", 1010))
  const h = open()
  await waitFor(() => expect(h.result.current.unconfirmed).toEqual(["5you"]))
  expect(h.result.current.canSubmit).toBe(false)
  act(() => h.result.current.confirmRecipients())
  await ready(h)
  await act(() => expect(h.result.current.submit()).rejects.toThrow("Invalid Transaction"))
  expect(h.result.current).toMatchObject({ error: "Invalid Transaction", canSubmit: false })
  expect(h.result.current.result).toBeUndefined()
  act(() => h.result.current.startAgain())
  await waitFor(() => expect(h.result.current.unconfirmed).toEqual(["5you"]))
  expect(h.result.current.canSubmit).toBe(false)
})

test("'already imported' means the node has it: not an error", async () => {
  client().submitAndWatch.mockRejectedValueOnce(new NodeError("Already Imported", 1013))
  const h = open()
  await ready(h)
  expect((await act(() => h.result.current.submit())).status).toBe("unknown")
})

test("a changed recipient after confirming asks again", async () => {
  known = false
  const h = open()
  await waitFor(() => expect(h.result.current.unconfirmed).toEqual(["5you"]))
  act(() => h.result.current.confirmRecipients())
  await ready(h)
  h.rerender({ d: draft("5other") })
  expect(h.result.current.canSubmit).toBe(false)
  await waitFor(() => expect(h.result.current.unconfirmed).toEqual(["5other"]))
  expect(h.result.current.canSubmit).toBe(false)
})

test("an empty account on the other network: the reason is the network, not its balance", async () => {
  const h = open()
  await ready(h)
  const was = balance.data
  balance.data = { free: 0n }
  h.rerender({ d: draft() })
  expect(h.result.current.blocked).toMatch("Not enough SILT")
  expect(h.result.current.short).toBeGreaterThan(0n)
  wallet = { client: new Fake("0xb"), network: B }
  h.rerender({ d: draft() })
  expect(h.result.current.blocked).toMatch("another network")
  expect(h.result.current.short).toBe(0n)
  balance.data = was
})

test("another network during an edit: stays stopped until the user starts again", async () => {
  const h = open()
  await ready(h)
  expect(h.result.current.network).toEqual({ name: "Net A", isTest: false })
  wallet = { client: new Fake("0xb"), network: B }
  h.rerender({ d: draft("5other") })
  await look()
  expect(h.result.current.blocked).toMatch("another network")
  h.rerender({ d: undefined })
  h.rerender({ d: draft() })
  await look()
  expect(h.result.current.blocked).toMatch("another network")
  expect(prepareTx).toHaveBeenCalledTimes(1)
  act(() => h.result.current.startAgain())
  await ready(h)
  expect(h.result.current.network?.name).toBe("Net B")
})

test("another network during a submit: the result still comes from the one it was sent on", async () => {
  const a = client()
  let finish = () => {}
  a.submitAndWatch.mockImplementationOnce((xt, hash) => {
    a.submitted.push(xt)
    return new Promise((resolve) => {
      finish = () => resolve(a.land(xt, hash))
    })
  })
  const h = open()
  await ready(h)
  let sent: Promise<unknown> = Promise.resolve()
  await act(async () => {
    sent = h.result.current.submit()
  })
  await waitFor(() => expect(a.submitted).toHaveLength(1))
  const b = new Fake("0xb")
  wallet = { client: b, network: B }
  h.rerender({ d: draft() })
  finish()
  expect(await act(() => sent)).toMatchObject({ status: "in-block" })
  expect(b.submitAndWatch).not.toHaveBeenCalled()
  expect(h.result.current.canSubmit).toBe(false)
})

test("the wallet's own notes failing after sending doesn't look like a failed payment", async () => {
  const h = open()
  await ready(h)
  const c = client()
  c.submitAndWatch.mockImplementationOnce(async (xt, hash) => {
    c.submitted.push(xt)
    writes = () => {
      throw new Error("Storage is full")
    }
    return c.land(xt, hash)
  })
  expect((await act(() => h.result.current.submit())).status).toBe("in-block")
  expect(h.result.current.error).toBeUndefined()
})

test("if it can't be noted first, it isn't sent", async () => {
  const h = open()
  await ready(h)
  writes = () => {
    throw new Error("Storage is full")
  }
  await act(() => expect(h.result.current.submit()).rejects.toThrow("Storage is full"))
  expect(client().submitted).toHaveLength(0)
  expect(h.result.current.canStartAgain).toBe(true)
})

const lost = () => client().submitAndWatch.mockRejectedValueOnce(new Error("Connection closed"))
const activity = () =>
  ((store.siltActivity ?? {}) as Record<string, { hash: string; status: string }[]>)[
    ACCOUNT.address
  ] ?? []

test("RS-1: found in a block whose events are gone: a result of its own, kept in Activity", async () => {
  lost()
  const c = client()
  const first = open()
  await ready(first)
  await act(() => first.result.current.submit())
  first.unmount()
  c.land(new Uint8Array([7, 0]), new Uint8Array([9, 0]))
  const block = c.best
  c.outcomeIn = async () => {
    throw new NodeError("State already discarded", 4003)
  }
  c.best = c.finalized = 5_000
  const again = open()
  await ready(again)
  expect(activity()).toMatchObject([{ hash: "0x0900", status: "unread", blockNumber: block }])
})

test("RS-1: a lost connection while reading a recent block is looked at again", async () => {
  lost()
  const c = client()
  const h = open()
  await ready(h)
  await act(() => h.result.current.submit())
  c.land(new Uint8Array([7, 0]), new Uint8Array([9, 0]))
  const { outcomeIn } = c
  c.outcomeIn = async () => {
    throw new Error("Connection closed")
  }
  await look()
  expect(h.result.current.result?.status).toBe("unknown")
  c.outcomeIn = outcomeIn
  await look()
  expect(h.result.current.result?.status).toBe("in-block")
})

test("RS-1: another unreadable block doesn't hide the one it is in", async () => {
  lost()
  const c = client()
  const h = open()
  await ready(h)
  await act(() => h.result.current.submit())
  c.land(new Uint8Array([7, 0]), new Uint8Array([9, 0]))
  c.best++
  const { call } = c
  c.call = async (m, p) =>
    m === "chain_getBlock" && p[0] === `0x${c.best}` ? (null as never) : call(m, p)
  await look()
  expect(h.result.current.result?.status).toBe("in-block")
})

test("RS-2: Activity lists it from the moment it is sent, then says it expired", async () => {
  lost()
  const c = client()
  const first = open()
  await ready(first)
  await act(() => first.result.current.submit())
  expect(activity()).toMatchObject([{ hash: "0x0900", status: "pending" }])
  first.unmount()
  c.best = c.finalized = 170
  await ready(open())
  expect(activity()).toMatchObject([{ hash: "0x0900", status: "expired" }])
})

test("RS-2: given up on: Activity keeps it as not known, with its hash", async () => {
  lost()
  const c = client()
  const first = open()
  await ready(first)
  await act(() => first.result.current.submit())
  first.unmount()
  c.call = async () => null as never
  c.best = c.finalized = 164 + 999
  const again = open()
  await waitFor(() => expect(again.result.current.blocked).toMatch("still being confirmed"))
  expect(activity()).toMatchObject([{ status: "pending" }])
  c.finalized = 164 + 1_000
  await look()
  await ready(again)
  expect(activity()).toMatchObject([{ hash: "0x0900", status: "unknown" }])
})

test("RS-2: turned down by the node: nothing was sent, so Activity has nothing", async () => {
  client().submitAndWatch.mockRejectedValueOnce(new NodeError("Invalid Transaction", 1010))
  const h = open()
  await ready(h)
  await act(() => expect(h.result.current.submit()).rejects.toThrow("Invalid Transaction"))
  expect(activity()).toEqual([])
  expect(store.siltSent).toEqual({})
})

test("RS-3: the same code after the node took it doesn't mean it was turned down", async () => {
  client().submitAndWatch.mockImplementationOnce(async (_xt, _hash, o) => {
    o.onSubmitted?.()
    throw new NodeError("Invalid Transaction", 1010)
  })
  const h = open()
  await ready(h)
  expect((await act(() => h.result.current.submit())).status).toBe("unknown")
  expect(activity()).toMatchObject([{ status: "pending" }])
})

test("RS-4: the result and the end of waiting are one write, so neither can be lost", async () => {
  const h = open()
  await ready(h)
  const seen: [number, string | undefined][] = []
  writes = (v) =>
    seen.push([
      Object.keys(v.siltSent as object).length,
      (v.siltActivity as Record<string, { status: string }[]>)[ACCOUNT.address][0]?.status,
    ])
  await act(() => h.result.current.submit())
  expect(seen).toEqual([
    [1, "pending"],
    [0, "in-block"],
  ])
})

test("nothing can be approved before the validators' names are there, and they don't change after", async () => {
  let answer = (_: Record<string, string>) => {}
  validatorLabels.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
  const h = open()
  await waitFor(() => expect(validatorLabels).toHaveBeenCalled())
  await look()
  expect(h.result.current).toMatchObject({ canSubmit: false, description: undefined })
  act(() => answer({ "5validator": "Acme" }))
  await ready(h)
  expect(h.result.current.description?.title).toBe("Acme")
  expect(h.result.current.exact?.title).toBe("5validator")
  // renamed on chain while the window is open
  validatorLabels.mockResolvedValue({ "5validator": "Evil" })
  await look()
  h.rerender({ d: draft() })
  await look()
  expect(h.result.current.description?.title).toBe("Acme")
  validatorLabels.mockResolvedValue({})
})

test.each([
  "lost",
  "unchecked",
])("WA-1: an earlier own account that is %s can't be paid or confirmed", async (found) => {
  standing = found
  const h = open()
  await waitFor(() => expect(h.result.current.blocked).toMatch(/account of yours/))
  expect(h.result.current).toMatchObject({ canSubmit: false, unconfirmed: [] })
  act(() => h.result.current.confirmRecipients())
  expect(h.result.current.canSubmit).toBe(false)
  await act(() => expect(h.result.current.submit()).rejects.toThrow("account of yours"))
  expect(siltSign).not.toHaveBeenCalled()
})

const asks = (call_module: string, call_function: string, args: Record<string, unknown>) => ({
  ...draft(),
  call: JSON.stringify({
    to: "5you",
    call_module,
    call_function,
    call_args: Object.entries(args).map(([name, value]) => ({ name, type: "", value })),
  }) as never,
})

test("WB-5: an order change is signed only while the order it changes can be read", async () => {
  const c = client()
  const order = (amount: number) => [
    { id: 7, netuid: 2, side: "Sell", amount, price: { n: 1, d: 2 }, stake_to: null },
  ]
  c.offers = order(100)
  const h = open(asks("OrderBook", "update_offer", { offer_id: 7, new_amount: 50 }))
  await ready(h)
  expect(h.result.current.offer).toMatchObject({ netuid: 2, side: "Sell", amount: 100n })
  // part of it trades while the review is open
  c.offers = order(80)
  await look()
  expect(h.result.current.offer?.amount).toBe(80n)
  for (const gone of [[], new Error("connection closed")]) {
    c.offers = gone
    await look()
    expect(h.result.current).toMatchObject({ canSubmit: false, offer: undefined })
    expect(h.result.current.blocked).toMatch(/can't read the order this changes/)
    c.offers = order(80)
    await look()
    expect(h.result.current.canSubmit).toBe(true)
  }
})

test("WB-9: registering a subnet waits for its price, and stops when it can't be read", async () => {
  const h = open(asks("SubtensorModule", "register_network", { hotkey: "5me" }))
  await look()
  expect(h.result.current).toMatchObject({ canSubmit: false, description: undefined })
  price = { isError: true }
  h.rerender({ d: asks("SubtensorModule", "register_network", { hotkey: "5me" }) })
  await waitFor(() => expect(h.result.current.blocked).toMatch(/what registering a subnet costs/))
  expect(h.result.current.canSubmit).toBe(false)
  price = { data: { cost: 5n } }
  h.rerender({ d: asks("SubtensorModule", "register_network", { hotkey: "5me" }) })
  await ready(h)
})
