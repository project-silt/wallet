import {
  type DappError,
  type ErrorCode,
  type SubmitRequest,
  type TxStatus,
  toCodecArgs,
} from "@common/siltDapp"
import type { SubstrateSigningRequest } from "@core/domains/signing/types"
import { api } from "@ui/api"
import { notify } from "@ui/components/Notifications"
import type { DecodedCall } from "@ui/silt/chain/describe"
import {
  assertSiltAddresses,
  type RecipientCore,
  refusedRecipient,
} from "@ui/silt/chain/recipients"
import { useAccounts, useClient } from "@ui/silt/hooks"
import { rewardsElsewhere, rewardsToNobody } from "@ui/silt/rewardsElsewhere"
import { markSent } from "@ui/silt/sentRequests"
import { siteStatus } from "@ui/silt/siteStatus"
import { type SiltDraft, useSiltReview } from "@ui/silt/useSiltReview"
import { useNetworkByGenesisHash } from "@ui/state/chaindata"
import { dappRequestId } from "@ui/state/requests"
import { provideContext } from "@ui/util/provideContext"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

const err = (code: ErrorCode, message: string): DappError => ({ code, message })

/** Compose the site's call with the node's runtime. Unknown or extra arguments are refused. */
const checkCall = (
  rt: {
    composeCall: (p: string, f: string, a: unknown) => Uint8Array
    decodeCall: (b: Uint8Array) => unknown
  },
  call: SubmitRequest["call"],
  core: RecipientCore
) => {
  // Recipients first: another network's address is refused, never re-encoded as 5….
  assertSiltAddresses(core, call.args)
  const args = toCodecArgs(call.args) as Record<string, unknown>
  const decoded = rt.decodeCall(rt.composeCall(call.pallet, call.method, args)) as DecodedCall
  const known = new Set(decoded.call_args.map((a) => a.name))
  const extra = Object.keys(args).filter((k) => !known.has(k))
  if (extra.length) throw new Error(`Unknown argument ${extra.join(", ")}`)
  return args
}

const usePolkadotSigningRequestProvider = ({
  signingRequest,
  onDone,
}: {
  signingRequest: SubstrateSigningRequest
  /** the next request, or close the window */
  onDone: () => void
}) => {
  const { t } = useTranslation()
  const { id, request, account, url } = signingRequest
  const requestId = dappRequestId(id)
  const { pallet, method } = request.call
  const chain = useNetworkByGenesisHash(request.genesisHash as `0x${string}`)
  const { data: client } = useClient()
  const accounts = useAccounts()

  const [args, setArgs] = useState<Record<string, unknown>>()
  /** why the request was refused without asking the user */
  const [refused, setRefused] = useState<string>()
  const [hash, setHash] = useState<`0x${string}`>()
  /** Approve was pressed: it may be on its way, so nothing here refuses it any more */
  const [isApproved, setIsApproved] = useState(false)

  useEffect(() => {
    api.dappShown(requestId).catch(() => {})
  }, [requestId])

  // The account was removed after the site asked, before or while this is open: say so, here and
  // to the site.
  const isMissing =
    !isApproved &&
    (!account || (!!accounts && !accounts.some((a) => a.address === account.address)))
  useEffect(() => {
    if (!isMissing) return
    const message = "That account is no longer in Silt Wallet."
    setRefused(message)
    api.dappReject(requestId, err("UnknownAccount", message)).catch(() => {})
  }, [isMissing, requestId])

  // biome-ignore lint/correctness/useExhaustiveDependencies: one request never changes
  useEffect(() => {
    if (!client || isMissing) return
    client
      .runtime()
      .then((rt) => checkCall(rt, request.call, client.core as unknown as RecipientCore))
      .then(setArgs, (e) => {
        const message = e instanceof Error ? e.message : String(e)
        setRefused(
          t("The site asked for {{call}} with arguments this chain doesn't accept: {{message}}", {
            call: `${pallet}.${method}`,
            message,
          })
        )
        api.dappReject(requestId, err("BadArgs", message)).catch(() => {})
      })
  }, [client, isMissing, requestId])

  const draft = useMemo<SiltDraft | undefined>(
    () =>
      args && {
        address: request.address,
        call: { pallet, name: method, params: args },
        summary: request.memo || `${pallet}.${method}`,
        genesis: String(request.genesisHash),
        request: requestId,
      },
    [args, pallet, method, request.address, request.memo, request.genesisHash, requestId]
  )
  const review = useSiltReview(draft)
  /** what its orders do on the book is on screen: nothing is approved before that (audit SD-3) */
  const [ordersShown, setOrdersShown] = useState(false)
  const { submit, result, description, short, blocked, recipients } = review

  // Told once for each thing that becomes known. The first is that it was sent.
  const told = useRef("")
  const tell = useCallback(
    (status: TxStatus) => {
      const key = `${status.status} ${status.blockHash ?? ""}`
      if (told.current === key) return
      told.current = key
      if (status.txHash) markSent(requestId)
      api.dappStatus(requestId, status).catch(() => {})
    },
    [requestId]
  )
  useEffect(() => {
    if (result) tell(siteStatus(requestId, result))
  }, [result, requestId, tell])

  const approve = useCallback(async () => {
    setIsApproved(true)
    try {
      // First, so a window closed from here on isn't taken for a refusal.
      await api.dappStatus(requestId, { id: requestId, status: "awaiting-approval" })
      const sent = await submit((hash) => {
        setHash(hash)
        tell({ id: requestId, status: "submitted", txHash: hash })
      })
      setHash(sent.hash)
    } catch (e) {
      setIsApproved(false)
      notify({ type: "error", title: t("Nothing was sent"), subtitle: (e as Error).message })
    }
  }, [submit, requestId, tell, t])

  const reject = useCallback(async () => {
    const reason =
      (description && !description.known) || (recipients && "?" in recipients)
        ? err("UnsupportedCall", "Silt Wallet can't describe this call.")
        : recipients && refusedRecipient(recipients)
          ? err("UnsupportedCall", "It pays an account that can't be used on this network.")
          : short > 0n
            ? err("InsufficientFee", "Not enough free SILT for the fee.")
            : blocked
              ? err("UnknownAccount", "This account can't sign on this network.")
              : err("Rejected", "The user declined.")
    await api.dappReject(requestId, reason).catch(() => {})
    onDone()
  }, [description, recipients, short, blocked, requestId, onDone])

  /** audit W-M1: a site asking to pay staking rewards to an account that isn't one of yours */
  const paysElsewhere = rewardsElsewhere(
    pallet,
    method,
    args,
    accounts ?? [],
    client?.core,
    recipients
  )

  return {
    request,
    account,
    url,
    chain,
    refused,
    review,
    ordersShown,
    setOrdersShown,
    hash,
    paysElsewhere,
    paysNobody: rewardsToNobody(pallet, method, args),
    approve,
    reject,
    onDone,
  }
}

export const [PolkadotSigningRequestProvider, usePolkadotSigningRequest] = provideContext(
  usePolkadotSigningRequestProvider
)
