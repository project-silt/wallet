// SPDX-License-Identifier: GPL-3.0-or-later
// Requests from websites (WALLET-DAPP-API.md, plan task D8), shown in a small wallet window after
// unlock, one at a time; and the Connected sites page, where a site can be disconnected.

import {
  type DappError,
  type ErrorCode,
  type SubmitRequest,
  toCodecArgs,
  toPageJson,
} from "@common/siltDapp"
import type { DappRequestView, Sites } from "@core/domains/dapp/types"
import type { Account } from "@talismn/keyring"
import { useEffect, useMemo, useState } from "react"
import { api } from "../../api"
import type { DecodedCall } from "../chain/describe"
import { useAccounts, useClient, useConnection, useCurrentAccount } from "../hooks"
import {
  type ActionDraft,
  Banner,
  Button,
  Card,
  Empty,
  errorText,
  Identicon,
  NotConnected,
  ReviewPanel,
  Row,
  Screen,
  Spinner,
} from "../ui"

const err = (code: ErrorCode, message: string): DappError => ({ code, message })

function SiteHeader({ origin, name }: { origin: string; name?: string }) {
  return (
    <Card className="flex flex-col gap-1">
      <span className="text-sub text-xs">Request from</span>
      <span className="break-all font-mono font-semibold text-sm">{origin}</span>
      {name && name !== origin && <span className="text-sub text-xs">calls itself “{name}”</span>}
    </Card>
  )
}

function ConnectRequest({
  request,
  onDone,
}: {
  request: Extract<DappRequestView, { kind: "connect" }>
  onDone: () => void
}) {
  const accounts = (useAccounts() ?? []).filter(
    (a) => a.type === "keypair" && (a.curve === "silt-mldsa65" || a.curve === "silt-legacy-mldsa65")
  )
  const current = useCurrentAccount()
  const [picked, setPicked] = useState<string[]>([])
  const [error, setError] = useState<string>()
  useEffect(() => {
    if (!picked.length && current?.type === "keypair") setPicked([current.address])
  }, [current, picked.length])

  return (
    <Screen title="Connect a site">
      <SiteHeader origin={request.origin} name={request.name} />
      <p className="text-sm text-sub">
        This site will see the addresses you pick. It can then ask you to sign transactions, and you
        will review each one here. It never sees your keys.
      </p>
      {accounts.length === 0 ? (
        <Empty>No account here can sign. Create or import one first.</Empty>
      ) : (
        <Card className="flex flex-col gap-1 p-2">
          {accounts.map((a) => (
            <label
              key={a.address}
              className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-second"
            >
              <input
                type="checkbox"
                checked={picked.includes(a.address)}
                onChange={(e) =>
                  setPicked(
                    e.target.checked
                      ? [...picked, a.address]
                      : picked.filter((x) => x !== a.address)
                  )
                }
              />
              <Identicon address={a.address} size={24} />
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold text-sm">{a.name}</span>
                <span className="truncate font-mono text-[11px] text-sub">{a.address}</span>
              </span>
            </label>
          ))}
        </Card>
      )}
      {error && <Banner kind="error">{error}</Banner>}
      <div className="grid grid-cols-2 gap-2">
        <Button
          kind="secondary"
          onClick={() =>
            api
              .dappReject(request.id, err("Rejected", "The user declined to connect."))
              .then(onDone)
          }
        >
          Reject
        </Button>
        <Button
          disabled={!picked.length}
          onClick={() =>
            api.dappApproveConnect(request.id, picked).then(onDone, (e) => setError(errorText(e)))
          }
        >
          Connect
        </Button>
      </div>
    </Screen>
  )
}

/** Compose the site's call with the node's runtime. Unknown or extra arguments are refused. */
async function checkCall(
  rt: {
    composeCall: (p: string, f: string, a: unknown) => Uint8Array
    decodeCall: (b: Uint8Array) => unknown
  },
  call: SubmitRequest["call"]
) {
  const args = toCodecArgs(call.args) as Record<string, unknown>
  const decoded = rt.decodeCall(rt.composeCall(call.pallet, call.method, args)) as DecodedCall
  const known = new Set(decoded.call_args.map((a) => a.name))
  const extra = Object.keys(args).filter((k) => !known.has(k))
  if (extra.length) throw new Error(`Unknown argument ${extra.join(", ")}`)
  return args
}

function SubmitRequestView({
  request,
  onDone,
}: {
  request: Extract<DappRequestView, { kind: "submit" }>
  onDone: () => void
}) {
  const { data: client } = useClient()
  const connection = useConnection()
  const accounts = useAccounts()
  const account = accounts?.find((a) => a.address === request.request.address) as
    | Account
    | undefined
  const [args, setArgs] = useState<Record<string, unknown>>()
  const [bad, setBad] = useState<string>()
  const { pallet, method } = request.request.call
  const status = (s: Parameters<typeof api.dappStatus>[1]) =>
    api.dappStatus(request.id, { ...s, id: request.id }).catch(() => {})

  useEffect(() => {
    if (!client) return
    client
      .runtime()
      .then((rt) => checkCall(rt, request.request.call))
      .then(setArgs, (e) => {
        const message = errorText(e)
        setBad(message)
        api.dappReject(request.id, err("BadArgs", message)).catch(() => {})
      })
  }, [client, request])

  const draft = useMemo<ActionDraft | undefined>(
    () =>
      args && {
        call: { pallet, name: method, params: args },
        summary: request.request.memo || `${pallet}.${method}`,
      },
    [args, pallet, method, request.request.memo]
  )

  if (bad)
    return (
      <Screen title="Request refused">
        <SiteHeader origin={request.origin} />
        <Banner kind="error">
          The site asked for {pallet}.{method} with arguments this chain doesn't accept: {bad}
        </Banner>
        <Button onClick={onDone}>Close</Button>
      </Screen>
    )
  if (!account || !draft)
    return connection.state === "connected" || connection.state === "connecting" ? (
      <Spinner />
    ) : (
      <Screen title="Review a request">
        <SiteHeader origin={request.origin} />
        <NotConnected />
        <Button
          kind="secondary"
          onClick={() => {
            api
              .dappReject(request.id, err("Rejected", "Silt Wallet isn't connected to the chain."))
              .catch(() => {})
            onDone()
          }}
        >
          Reject the request
        </Button>
      </Screen>
    )

  // Audit W-M1: a site asking to pay staking rewards to an account that isn't one of yours.
  const elsewhere = rewardsElsewhere(pallet, method, args, accounts ?? [], client?.core)

  return (
    <Screen title="Review a request">
      <SiteHeader origin={request.origin} />
      {request.request.memo && (
        <Card>
          <Row label={`Note from ${new URL(request.origin).host}`}>
            <span className="text-sub">{request.request.memo}</span>
          </Row>
        </Card>
      )}
      {elsewhere && (
        <Banner kind="error">
          This site asks to send all your future staking rewards to {elsewhere}, which is not one of
          your accounts. Only approve if you meant to pay your rewards to someone else.
        </Banner>
      )}
      <ReviewPanel
        account={account}
        draft={draft}
        onClose={onDone}
        onSubmitted={(hash) => status({ id: request.id, status: "submitted", txHash: hash })}
        onDone={(o) =>
          status({
            id: request.id,
            status: o.ok ? "in-block" : "failed",
            txHash: o.hash,
            blockHash: o.blockHash,
            blockNumber: o.blockNumber,
            fee: o.fee?.toString(),
            events: o.events.map((e) => ({
              pallet: e.pallet,
              name: e.name,
              data: toPageJson(e.fields),
            })),
            error: o.ok ? undefined : err("ChainError", o.error ?? "The transaction failed"),
          })
        }
        onCancel={(why) =>
          api
            .dappReject(
              request.id,
              why === "insufficient-fee"
                ? err("InsufficientFee", "Not enough free SILT for the fee.")
                : why === "unknown-call"
                  ? err("UnsupportedCall", "Silt Wallet can't describe this call.")
                  : why === "cannot-sign"
                    ? err("UnknownAccount", "This account can't sign on this network.")
                    : err("Rejected", "The user declined.")
            )
            .catch(() => {})
        }
        onSendFailed={(message, sent) => {
          if (sent) status({ id: request.id, status: "dropped", error: err("Dropped", message) })
        }}
      />
    </Screen>
  )
}

/** The request window: the first waiting request; closes itself when none are left. */
export function DappRequests() {
  const [requests, setRequests] = useState<DappRequestView[]>()
  const [current, setCurrent] = useState<DappRequestView>()
  useEffect(() => api.dappRequestsSubscribe(setRequests), [])

  // Pin the request being reviewed: it leaves the queue when sent, but its result stays on screen.
  useEffect(() => {
    if (!current && requests?.length) setCurrent(requests[0])
  }, [current, requests])
  useEffect(() => {
    if (current) api.dappShown(current.id).catch(() => {})
  }, [current])

  const next = () => {
    const rest = (requests ?? []).filter((r) => r.id !== current?.id)
    if (!rest.length) window.close()
    setCurrent(undefined)
  }

  if (!requests) return <Spinner />
  if (!current)
    return (
      <Screen title="Requests">
        <Empty>No requests are waiting.</Empty>
        <Button onClick={() => window.close()}>Close</Button>
      </Screen>
    )
  const waiting = requests.filter((r) => r.id !== current.id).length
  return (
    <div className="flex h-full flex-col">
      {waiting > 0 && (
        <div className="bg-mint px-4 py-1 text-center text-xs">
          {waiting} more request{waiting === 1 ? "" : "s"} waiting
        </div>
      )}
      {current.kind === "connect" ? (
        <ConnectRequest key={current.id} request={current} onDone={next} />
      ) : (
        <SubmitRequestView key={current.id} request={current} onDone={next} />
      )}
    </div>
  )
}

export function ConnectedSites() {
  const [sites, setSites] = useState<Sites>()
  const accounts = useAccounts()
  useEffect(() => api.dappSitesSubscribe(setSites), [])
  const name = (a: string) => accounts?.find((x) => x.address === a)?.name ?? `${a.slice(0, 8)}…`
  const list = Object.values(sites ?? {}).sort((a, b) => b.connectedAt - a.connectedAt)
  return (
    <Screen title="Connected sites" back="/settings">
      {sites === undefined ? (
        <Spinner />
      ) : list.length === 0 ? (
        <Empty>No sites are connected. Sites ask to connect from their own page.</Empty>
      ) : (
        list.map((s) => (
          <Card key={s.origin} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="break-all font-mono font-semibold text-sm">{s.origin}</span>
              <Button
                kind="secondary"
                className="h-8 shrink-0 px-3 text-xs"
                onClick={() => api.dappRevoke(s.origin)}
              >
                Disconnect
              </Button>
            </div>
            <span className="text-sub text-xs">
              Sees {s.accounts.map(name).join(", ")} · since{" "}
              {new Date(s.connectedAt).toLocaleDateString()}
            </span>
          </Card>
        ))
      )}
      <p className="text-[11px] text-sub">
        Only siltapp.io, its testnet and localnet sites, and pages on this computer can ask to
        connect.
      </p>
    </Screen>
  )
}

/**
 * The payee address when a staking call sends rewards to an account outside this wallet
 * (`payee: {Account: x}` on `Staking.bond` or `Staking.set_payee`), else undefined.
 */
export function rewardsElsewhere(
  pallet: string,
  method: string,
  args: Record<string, unknown> | undefined,
  accounts: { address: string; type: string }[],
  core?: { ss58Decode(a: string): Uint8Array; ss58Encode(k: Uint8Array, f?: number): string }
): string | undefined {
  if (pallet !== "Staking" || (method !== "bond" && method !== "set_payee")) return undefined
  const payee = args?.payee
  if (!payee || typeof payee !== "object" || !("Account" in payee)) return undefined
  const raw = String((payee as { Account: unknown }).Account)
  let target = raw
  try {
    if (core) target = core.ss58Encode(core.ss58Decode(raw), 42)
  } catch {
    return raw
  }
  const mine = accounts.some((a) => a.type === "keypair" && a.address === target)
  return mine ? undefined : target
}
