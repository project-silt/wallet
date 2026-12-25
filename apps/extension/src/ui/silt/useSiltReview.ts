// SPDX-License-Identifier: GPL-3.0-or-later
// The one way a screen signs. A screen hands over a call; this prepares it, decodes the prepared
// bytes, checks every recipient and the balance, and only then offers `submit`. The rules are
// those of 4.1's review panel (audited at be988e5), without its look.
import type { Account } from "@talismn/keyring"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { SiltClient } from "./chain/client"
import {
  type DecodedCall,
  type DescribeContext,
  type Description,
  describeCall,
  describeDeveloperCall,
} from "./chain/describe"
import {
  burnedRegisterNetuid,
  type NeuronBurn,
  neuronBurn,
  type Offer,
  offersOf,
} from "./chain/reads"
import {
  destinationsOf,
  inTime,
  ownAccounts,
  refusedRecipient,
  type Standing,
  standings,
} from "./chain/recipients"
import { feeShortfall, type SiltCall } from "./chain/tx"
import { alphaUnit, toBig } from "./chain/units"
import { type ValidatorLabels, validatorLabels } from "./chain/validatorNames"
import {
  holdNetwork,
  useAccounts,
  useBalance,
  useChainInfo,
  useClient,
  useLegacySigning,
  useMarketRules,
  useNetwork,
  useRegistration,
  useStakingChain,
  useSubnets,
} from "./hooks"
import { plainError } from "./plainError"
import { isMainnet, type Network, presetOf, readSent, STILL_SENDING } from "./settings"
import {
  isOver,
  type Review,
  review,
  type SendResult,
  settle,
  signAndSubmit,
  WRONG_CHAIN,
} from "./submit"

export type SiltDraft = {
  /** the signing account */
  address: string
  call: SiltCall
  /** a short name for Activity; the review always describes the decoded bytes instead */
  summary: string
  /** the chain a site asked for, by genesis hash: refused on any other */
  genesis?: string
  /** the website request this answers */
  request?: string
  /** that request's checked runtime spec: signing refuses on another (W45-3) */
  specVersion?: number
  /** a site's developer call (4.5.0, testnet only): described by describeDeveloperCall */
  advanced?: boolean
  /** SILT the call takes besides its fee, when the decoded call doesn't show it */
  spendSilt?: bigint
}

export type SiltReview = {
  account?: Account
  /** the network it was prepared on, always to be shown with the review */
  network?: { name: string; isTest: boolean }
  /** the call decoded from the prepared bytes, and the client it was prepared with */
  decoded?: DecodedCall
  client?: SiltClient
  /** the order the call changes, as the chain has it now; undefined when it can't be read */
  offer?: Offer
  isReadingOrder: boolean
  /** what the prepared bytes do, in plain words; undefined until they are decoded */
  description?: Description
  /** the same with every digit, for the tooltips of what is shown shorter */
  exact?: Description
  /** the most the network can charge, in grains */
  fee?: bigint
  /** SILT missing to pay for the call and its fee, in grains */
  short: bigint
  /** every account the call pays, and how the wallet knows it; undefined while checking */
  recipients?: Record<string, Standing>
  /** recipients to show on the stop screen before anything can be signed */
  unconfirmed: string[]
  confirmRecipients: () => void
  /** why it can't be signed, in words for the user; undefined when it can or is still loading */
  blocked?: string
  /** why preparing or sending failed. Nothing was sent. */
  error?: string
  isLoading: boolean
  canSubmit: boolean
  isSubmitting: boolean
  /**
   * Signs and sends the reviewed bytes, once. Rejects only if nothing was sent. "unknown" means
   * it was sent and the result isn't known yet: don't offer it again.
   */
  submit: (onSubmitted?: (hash: `0x${string}`) => void) => Promise<SendResult>
  /** what became of it; an "unknown" one is looked up until it settles */
  result?: SendResult
  /** true when nothing was sent, or the result is known */
  canStartAgain: boolean
  /** Prepare and check everything again, recipients and network included. Never by itself. */
  startAgain: () => void
}

const errorText = (e: unknown) => plainError(e instanceof Error ? e.message : String(e))

/** A draft's content: a screen may build a new object with the same content on every render. */
const keyOf = (draft: SiltDraft | undefined) =>
  draft &&
  JSON.stringify(draft, (_, v) =>
    typeof v === "bigint" ? `${v}n` : v instanceof Uint8Array ? Array.from(v) : v
  )

/** Names and tickers for the plain-word description. */
export function useDescribeContext(): DescribeContext {
  const subnets = useSubnets()
  const accounts = useAccounts()
  const rules = useMarketRules()
  const chain = useStakingChain()
  const burn = useRegistration()
  const info = useChainInfo()
  return useMemo(() => {
    const symbols = new Map(subnets.data?.map((s) => [s.netuid, s.symbol]))
    const names = new Map(accounts?.map((a) => [a.address, a.name ?? ""]))
    return {
      symbol: (n: number) => symbols.get(n) ?? alphaUnit(n),
      nameOf: (a: string) => names.get(a) || undefined,
      offerDeposit: rules.data?.offerDeposit,
      bondingDuration: chain.data?.bondingDuration,
      registrationBurn: burn.data?.cost,
      registrationWhen: registrationWhen(burn.data?.nextBlock, info.data?.best),
    }
  }, [subnets.data, accounts, rules.data, chain.data, burn.data, info.data?.best])
}

const NOT_ENOUGH = "Not enough SILT for this and its fee."
const BLOCK_MS = 3_000

/** When the next subnet registration can land: "now", or about when that is. */
export function registrationTime(nextBlock?: number, best?: number): string | undefined {
  if (nextBlock === undefined || best === undefined) return undefined
  // The transaction lands in a later block than the one we see.
  if (nextBlock <= best + 1) return "now"
  const at = new Date(Date.now() + (nextBlock - best) * BLOCK_MS)
  return `about ${at.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })}`
}

/** The same with its block, for the review. */
function registrationWhen(nextBlock?: number, best?: number): string | undefined {
  const time = registrationTime(nextBlock, best)
  return !time || time === "now"
    ? time
    : `from block ${nextBlock?.toLocaleString("en-US")}, ${time}`
}

const SETTLE = 6_000

/** The number of the order a call changes (not cancels), if it does. */
const changedOrder = (call: DecodedCall | undefined): bigint | undefined => {
  if (call?.call_module !== "OrderBook" || call.call_function !== "update_offer") return undefined
  const arg = (name: string) => call.call_args.find((x) => x.name === name)?.value
  try {
    return toBig(arg("new_amount")) > 0n ? toBig(arg("offer_id")) : undefined
  } catch {
    return undefined // describeCall refuses it
  }
}
const isRegistration = (call: DecodedCall | undefined) =>
  call?.call_module === "SubtensorModule" && call.call_function === "register_network"

/** The chain this form works on: the first one it saw. Only startAgain moves it (audit UR-2). */
type Origin = { client: SiltClient; network: Network }
type Prepared = { key: string; origin: Origin; review: Review }

export function useSiltReview(draft: SiltDraft | undefined): SiltReview {
  const { data: client } = useClient()
  const network = useNetwork()
  const accounts = useAccounts()
  const key = keyOf(draft)
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key is the draft's content
  const stable = useMemo(() => draft, [key])
  const account = accounts?.find((a) => a.address === stable?.address)
  const mine = useMemo(() => ownAccounts(accounts ?? []), [accounts])
  const { data: balance } = useBalance(stable?.address)

  /** counts startAgain: everything below belongs to one round */
  const [round, setRound] = useState(0)
  const [origin, setOrigin] = useState<Origin>()
  const [prepared, setPrepared] = useState<Prepared>()
  const [failed, setFailed] = useState<{ key: string; text: string }>()
  const [waiting, setWaiting] = useState(false)
  const [stand, setStand] = useState<{ review: Review; value: Record<string, Standing> }>()
  const [labels, setLabels] = useState<{ review: Review; value: ValidatorLabels }>()
  // Confirmed for one draft only: a changed draft asks again.
  const [confirmed, setConfirmed] = useState<{ key: string; accounts: string[] }>()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [result, setResult] = useState<SendResult>()
  // One attempt per round. A ref: a second click can come before the next render.
  const tried = useRef(false)
  const [attempted, setAttempted] = useState(false)

  // While a transaction is being put together, this page doesn't move to mainnet by itself.
  const active = !!stable
  useEffect(() => (active ? holdNetwork() : undefined), [active])

  useEffect(() => {
    if (active && !origin && client && network) setOrigin({ client, network })
  }, [active, origin, client, network])
  // The wallet went to another network since this was opened: it stops here, whatever is edited,
  // instead of quietly preparing the same call there (audit MC-1).
  const moved =
    !!origin &&
    ((!!client && origin.client !== client) ||
      (!!network &&
        (network.endpoint !== origin.network.endpoint ||
          network.genesis !== origin.network.genesis)))

  const address = account?.address
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per draft content and round
  useEffect(() => {
    if (!origin || !account || !stable || !key || moved || attempted) return
    if (prepared?.key === key) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    setFailed(undefined)
    const prepare = async () => {
      // One sent earlier, maybe from another page, must have its result first (audit UR-1).
      const sent = await readSent(await origin.client.genesisHash(), account.address)
      if (sent && !(await isOver(origin.client, sent))) {
        if (!live) return
        setWaiting(true)
        timer = setTimeout(run, SETTLE)
        return
      }
      if (!live) return
      setWaiting(false)
      const r = await review(origin.client, account, stable.call, stable.summary, stable.genesis)
      if (live) setPrepared({ key, origin, review: r })
    }
    const run = () => prepare().catch((e) => live && setFailed({ key, text: errorText(e) }))
    run()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [origin, address, key, moved, attempted, round])

  const current = prepared?.key === key && prepared?.origin === origin ? prepared : undefined
  const r = current?.review

  // Who the call pays (nested calls included), and whether Silt knows each of them.
  useEffect(() => {
    if (!origin || !r || !accounts || !key || moved || attempted) return
    let live = true
    const look = async () =>
      standings(origin.client, destinationsOf(r.decoded), {
        ...mine,
        isMainnet: await isMainnet(r.tx.genesis),
      })
    look().then(
      (value) => live && setStand({ review: r, value }),
      (e) => live && setFailed({ key, text: errorText(e) })
    )
    return () => {
      live = false
    }
  }, [origin, r, accounts, mine, key, moved, attempted])

  // What its validators are called. Read once, from the chain it was prepared on: the text doesn't
  // change while it is being read, and nothing can be signed before it is there (W7, 4.3.3).
  const signer = account?.address
  const hasLabels = !!labels && labels.review === r
  useEffect(() => {
    if (!origin || !r || !signer || hasLabels) return
    let live = true
    validatorLabels(origin.client, r.decoded, signer).then(
      (value) => live && setLabels({ review: r, value })
    )
    return () => {
      live = false
    }
  }, [origin, r, signer, hasLabels])

  // The order it changes, read again and again: others can trade with it while this is open.
  const changes = changedOrder(r?.decoded)
  const [order, setOrder] = useState<{ review: Review; value?: Offer }>()
  useEffect(() => {
    if (!origin || !r || !signer || changes === undefined || moved || attempted) return
    let live = true
    let timer: ReturnType<typeof setTimeout>
    const look = async () => {
      const offers = await inTime(() => offersOf(origin.client, signer), undefined)
      if (!live) return
      const value = offers?.find((o) => o.id === changes)
      setOrder((was) => {
        const same =
          was?.review === r &&
          was.value?.amount === value?.amount &&
          was.value?.price.n === value?.price.n &&
          was.value?.price.d === value?.price.d
        return same ? was : { review: r, value }
      })
      timer = setTimeout(look, SETTLE)
    }
    look()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [origin, r, signer, changes, moved, attempted])
  const hasOrder = changes === undefined || (!!order && order.review === r)
  const offer = changes !== undefined && order && order.review === r ? order.value : undefined

  // A result that isn't known yet is looked up until it is.
  useEffect(() => {
    if (result?.status !== "unknown" || !origin) return
    let live = true
    let timer: ReturnType<typeof setTimeout>
    const look = () =>
      settle(origin.client, result.sent)
        .catch(() => undefined)
        .then((found) => {
          if (!live) return
          if (found) setResult(found)
          else timer = setTimeout(look, SETTLE)
        })
    look()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [result, origin])

  const recipients = stand && stand.review === r ? stand.value : undefined
  const accepted = useMemo(
    () => (confirmed?.key === key ? (confirmed?.accounts ?? []) : []),
    [confirmed, key]
  )
  const unconfirmed = recipients
    ? Object.keys(recipients).filter((d) => recipients[d] === "unknown" && !accepted.includes(d))
    : []

  const isLegacy = account?.type === "keypair" && account.curve === "silt-legacy-mldsa65"
  const legacy = useLegacySigning(account?.address, isLegacy)
  // After a move these come from the other network: the review keeps what it last read on its own (RG-1).
  const latest = useDescribeContext()
  const price = useRegistration()
  const registers = isRegistration(r?.decoded)
  // A miner registration's price, from the network this review is on, for this review (F2).
  const minerNet = burnedRegisterNetuid(r?.decoded)
  const [miner, setMiner] = useState<{ review: Review; value?: NeuronBurn }>()
  useEffect(() => {
    if (!origin || !r || minerNet === undefined || moved || attempted) return
    let live = true
    let timer: ReturnType<typeof setTimeout>
    const look = async () => {
      const value = await inTime(() => neuronBurn(origin.client, minerNet), undefined)
      if (!live) return
      setMiner((was) =>
        was?.review === r &&
        was.value?.burn === value?.burn &&
        was.value?.maxBurn === value?.maxBurn
          ? was
          : { review: r, value }
      )
      timer = setTimeout(look, SETTLE)
    }
    look()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [origin, r, minerNet, moved, attempted])
  const minerPrice = miner && miner.review === r ? miner.value : undefined
  const hasPrice =
    (!registers || latest.registrationBurn !== undefined || price.isError) &&
    (minerNet === undefined || (!!miner && miner.review === r))
  const kept = useRef(latest)
  if (!moved) kept.current = latest
  const base = kept.current
  const ctx = useMemo(() => ({ ...base, neuronBurn: minerPrice }), [base, minerPrice])
  const fromSite = !!stable?.request
  const describe = stable?.advanced && fromSite ? describeDeveloperCall : describeCall
  const validators = hasLabels ? labels.value : undefined
  const description = useMemo(
    () =>
      r && account && validators && hasOrder && hasPrice
        ? describe(r.decoded, { ...ctx, offer, signer: account.address, fromSite, validators })
        : undefined,
    [r, ctx, account, fromSite, validators, offer, hasOrder, hasPrice, describe]
  )
  const exact = useMemo(
    () =>
      r && account && validators && hasOrder && hasPrice
        ? describe(r.decoded, { ...ctx, offer, signer: account.address, fromSite, exact: true })
        : undefined,
    [r, ctx, account, fromSite, validators, offer, hasOrder, hasPrice, describe]
  )
  const asked = stable?.spendSilt ?? 0n
  const spend = description && description.spendSilt > asked ? description.spendSilt : asked
  const lacking = r && balance ? feeShortfall(balance.free, r.tx.fee, spend) : 0n

  const legacyError = isLegacy && legacy.error ? errorText(legacy.error) : undefined
  const stopped = moved
    ? WRONG_CHAIN
    : waiting
      ? STILL_SENDING
      : accounts && stable && !account
        ? "This account isn't in the wallet."
        : account && account.type !== "keypair"
          ? "This address is watch-only. Add the account's recovery words to sign."
          : isLegacy && legacy.data === "disabled"
            ? "This network doesn't accept signatures from mining accounts (HashedAccounts is off). Check that you're connected to Silt."
            : isLegacy && legacy.data === "not-migrated"
              ? "This account isn't on this network, so its key can't sign here. Only mining accounts that had SILT when the first Silt chain ended are."
              : recipients && "?" in recipients
                ? "The wallet can't read who this pays, so it won't sign it."
                : recipients && refusedRecipient(recipients)
                  ? refusedRecipient(recipients)
                  : changes !== undefined && hasOrder && !offer
                    ? "The wallet can't read the order this changes, so it won't sign it. The order may be filled or cancelled already."
                    : registers && description && ctx.registrationBurn === undefined
                      ? "The wallet can't read what registering a subnet costs right now, so it won't sign it."
                      : minerNet !== undefined && description && ctx.neuronBurn === undefined
                        ? "The wallet can't read what registering on this subnet costs right now, so it won't sign it."
                        : description && !description.known
                          ? "The wallet can't read this request, so it won't sign it."
                          : lacking > 0n
                            ? NOT_ENOUGH
                            : undefined
  // Once it is being sent, its result is what counts.
  const blocked = attempted ? undefined : stopped
  // Only where that is the reason: on another network this would be that network's balance.
  const short = blocked === NOT_ENOUGH ? lacking : 0n
  const error =
    (failed && (attempted || failed.key === key) ? failed.text : undefined) ?? legacyError
  const ready =
    !!origin &&
    !!account &&
    !!r &&
    !!recipients &&
    !!description?.known &&
    !!balance &&
    (!isLegacy || legacy.data === "ready") &&
    !error
  const canSubmit = ready && !blocked && !unconfirmed.length && !attempted

  const submit = useCallback(
    async (onSubmitted?: (hash: `0x${string}`) => void) => {
      if (tried.current) throw new Error("This was already sent once. Start again to send another.")
      if (!canSubmit || !origin || !account || !r || !description || !key)
        throw new Error(blocked ?? error ?? "This isn't ready to sign yet.")
      tried.current = true
      setAttempted(true)
      setIsSubmitting(true)
      try {
        const sent = await signAndSubmit(
          origin.client,
          account,
          { ...r, summary: description.title },
          { onSubmitted, request: stable?.request, specVersion: stable?.specVersion },
          { ...mine, confirmed: accepted }
        )
        setResult(sent)
        return sent
      } catch (e) {
        setFailed({ key, text: errorText(e) })
        throw e
      } finally {
        setIsSubmitting(false)
      }
    },
    [canSubmit, origin, account, r, description, key, blocked, error, mine, stable, accepted]
  )

  const canStartAgain = !isSubmitting && result?.status !== "unknown"
  const startAgain = useCallback(() => {
    if (!canStartAgain) return
    tried.current = false
    setAttempted(false)
    setOrigin(undefined)
    setPrepared(undefined)
    setFailed(undefined)
    setWaiting(false)
    setStand(undefined)
    setLabels(undefined)
    setConfirmed(undefined)
    setResult(undefined)
    setRound((n) => n + 1)
  }, [canStartAgain])

  return {
    account,
    network: current && {
      name: current.origin.network.name,
      isTest: current.review.tx.genesis === presetOf("testnet").genesis,
    },
    decoded: r?.decoded,
    client: current?.origin.client,
    offer,
    isReadingOrder: !hasOrder,
    description,
    exact,
    fee: r?.tx.fee,
    short,
    recipients,
    unconfirmed,
    confirmRecipients: () => key && setConfirmed({ key, accounts: [...accepted, ...unconfirmed] }),
    blocked,
    error,
    isLoading: active && !ready && !blocked && !error && !attempted,
    canSubmit,
    isSubmitting,
    submit,
    result,
    canStartAgain,
    startAgain,
  }
}
