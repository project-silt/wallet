import type { Unstaking } from "@ui/domains/Staking/shared/leftoverStake"
import { useLeftoverStake } from "@ui/domains/Staking/shared/useLeftoverStake"
import { cancelOffer } from "@ui/silt/chain/calls"
import { lastPrice, type Offer, offersOf, orderBook } from "@ui/silt/chain/reads"
import { estimateFee } from "@ui/silt/chain/tx"
import { alphaUnit, priceToFraction, rateText, showAmount, signingUnit } from "@ui/silt/chain/units"
import {
  useBalance,
  useBook,
  useClient,
  useLastPrice,
  useMarketRules,
  useOffers,
  usePositions,
  useSubnets,
} from "@ui/silt/hooks"
import { useSiltQuery } from "@ui/silt/useSiltQuery"
import { type SiltDraft, useSiltReview } from "@ui/silt/useSiltReview"
import { useTokens, useTokensMap } from "@ui/state/chaindata"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useSwapAddresses } from "./hooks/useSwapAddresses"
import type { SwapInit } from "./hooks/useSwapModal"
import { useSwapWarnings } from "./hooks/useSwapWarnings"
import type { OwnOrders } from "./own-orders"
import {
  checkOrder,
  type OrderInput,
  orderDraft,
  readMarket,
  recheckOrder,
  type Side,
  spendableSilt,
  stakeSold,
} from "./swap-order"

type SwapProviderProps = {
  stateInit: SwapInit | null
}

export type SwapView = "form" | "confirm" | "submitted"

/** An order as the user reviews it: it doesn't follow the order book any more. */
export type SwapOrder = {
  draft: SiltDraft
  side?: Side
  /** undefined when it cancels an order */
  trade?: {
    fromTokenId: string
    toTokenId: string
    fromAmount: bigint
    toAmount: bigint
    /** the alpha's ticker: its token is gone once the wallet is on another network */
    symbol: string
    isLimit: boolean
  }
  /** undefined unless it sells straight from stake */
  fromStake?: Unstaking
  /** what the decoded transaction can't say: how the price compares */
  details: [string, string][]
  warnings: string[]
  /** the user's own orders it may cancel */
  ownOrders?: OwnOrders
}

export const useSwapContextProvider = ({ stateInit }: SwapProviderProps) => {
  const { t } = useTranslation()

  // -- View --
  const [swapView, setSwapView] = useState<SwapView>("form")

  // -- Core form state --
  const [fromTokenIdRaw, setFromTokenIdRaw] = useState<string | null>(null)
  const [toTokenIdRaw, setToTokenIdRaw] = useState<string | null>(null)
  const [fromAmount, setFromAmount] = useState<bigint | null>(null)
  /** the amount as typed, shared by the field and its message (BH-2) */
  const [fromText, setFromText] = useState("")
  const [isLimit, setIsLimit] = useState(false)
  const [limitText, setLimitText] = useState("")
  /** the validator the alpha is sold from; empty: free alpha */
  const [fromHotkey, setFromHotkey] = useState("")
  /** the validator bought alpha is staked with; empty: it stays free */
  const [stakeTo, setStakeTo] = useState("")

  // -- Tokens: SILT, and the alpha of each subnet --
  const allTokens = useTokens()
  const tokensMap = useTokensMap()
  const subnets = useSubnets()
  const { siltId, alphaIds } = useMemo(
    () => ({
      siltId: allTokens.find((t) => t.type === "substrate-native")?.id,
      // staked positions are tokens too: they are a source to sell from, not a market
      alphaIds: allTokens.flatMap((t) => (t.type === "substrate-dtao" && !t.hotkey ? [t.id] : [])),
    }),
    [allTokens]
  )
  // A token of a network the wallet has left is no longer there.
  const fromTokenId = fromTokenIdRaw && tokensMap[fromTokenIdRaw] ? fromTokenIdRaw : null
  const toTokenId = toTokenIdRaw && tokensMap[toTokenIdRaw] ? toTokenIdRaw : null

  const fromAssetIds = useMemo(
    () => (siltId && alphaIds.length ? [siltId, ...alphaIds] : undefined),
    [siltId, alphaIds]
  )
  // Every market is SILT against one alpha: alpha can't be traded for alpha in one order.
  const toAssetIds = useMemo(() => {
    if (!siltId || !fromAssetIds) return undefined
    if (!fromTokenId) return fromAssetIds
    return fromTokenId === siltId ? alphaIds : [siltId]
  }, [siltId, alphaIds, fromAssetIds, fromTokenId])

  const setPair = useCallback((from: string | null, to: string | null) => {
    setFromTokenIdRaw(from)
    setToTokenIdRaw(to)
    setFromAmount(null)
    setFromText("")
    setLimitText("")
    setFromHotkey("")
    setStakeTo("")
  }, [])

  const setFromTokenId = useCallback(
    (tokenId: string | null) => {
      if (!tokenId || !siltId) return setPair(null, toTokenId)
      if (tokenId !== siltId) return setPair(tokenId, siltId)
      setPair(tokenId, toTokenId === siltId ? fromTokenId : toTokenId)
    },
    [setPair, siltId, fromTokenId, toTokenId]
  )

  const setToTokenId = useCallback(
    (tokenId: string | null) => {
      if (!tokenId || !siltId) return setPair(fromTokenId, null)
      if (tokenId !== siltId) return setPair(siltId, tokenId)
      setPair(fromTokenId === siltId ? toTokenId : fromTokenId, tokenId)
    },
    [setPair, siltId, fromTokenId, toTokenId]
  )

  // -- The account that trades --
  const { fromAddress, setFromAddress, resetFromAddressManuallySet, setFromAddressManuallySet } =
    useSwapAddresses({ fromTokenId })

  // -- Initialize form from stateInit (one-shot per mount) --
  const initDone = useRef(false)

  useEffect(() => {
    if (initDone.current || !fromAssetIds) return
    initDone.current = true
    const { fromTokenId: from, toTokenId: to } = stateInit ?? {}
    if (from && fromAssetIds.includes(from)) setFromTokenId(from)
    else if (to && fromAssetIds.includes(to)) setToTokenId(to)
    // nothing asked for: start from SILT (Lee, 4.4)
    else if (siltId) setFromTokenId(siltId)
  }, [stateInit, fromAssetIds, siltId, setFromTokenId, setToTokenId])

  useEffect(() => {
    if (!stateInit?.fromAddress) return
    setFromAddressManuallySet(stateInit.fromAddress)
  }, [stateInit?.fromAddress, setFromAddressManuallySet])

  const reverse = useCallback(() => {
    setPair(toTokenId, fromTokenId)
    resetFromAddressManuallySet()
  }, [setPair, fromTokenId, toTokenId, resetFromAddressManuallySet])

  // -- The market --
  const side: Side = fromTokenId && fromTokenId !== siltId ? "Sell" : "Buy"
  const alphaToken = tokensMap[(side === "Buy" ? toTokenId : fromTokenId) ?? ""]
  const netuid = alphaToken?.type === "substrate-dtao" ? alphaToken.netuid : undefined
  const symbol = alphaToken?.symbol ?? "alpha"

  const { data: client } = useClient()
  const book = useBook(netuid)
  const last = useLastPrice(netuid)
  const rules = useMarketRules()
  const balance = useBalance(fromAddress ?? undefined)
  const offers = useOffers(fromAddress ?? undefined)
  const positions = usePositions(fromAddress ?? undefined)

  // -- What the account has. Undefined: not read, which isn't 0 --
  const silt = balance.data ? balance.data.free - balance.data.frozen : undefined
  const position = positions.data?.find((p) => p.netuid === netuid)
  const freeAlpha = positions.data ? (position?.free ?? 0n) : undefined
  const alpha = fromHotkey
    ? positions.data && (position?.staked.find((s) => s.hotkey === fromHotkey)?.amount ?? 0n)
    : freeAlpha
  const deposit = isLimit ? (rules.data?.offerDeposit ?? 0n) : 0n
  const available =
    side === "Sell" ? alpha : silt === undefined ? undefined : spendableSilt(silt, deposit)
  const toBalance = side === "Buy" ? freeAlpha : silt

  const limit = useMemo(() => {
    try {
      return limitText ? priceToFraction(limitText) : undefined
    } catch {
      return null
    }
  }, [limitText])

  // Set by the user to go further than 5% past the best price; any change to the order clears it.
  const orderKey = [
    netuid,
    side,
    fromAmount,
    fromAddress,
    fromHotkey,
    stakeTo,
    isLimit && limitText,
  ].join(" ")
  const [anyPriceFor, setAnyPriceFor] = useState<string>()
  const anyPrice = anyPriceFor === orderKey
  const setAnyPrice = useCallback(
    (checked: boolean) => setAnyPriceFor(checked ? orderKey : undefined),
    [orderKey]
  )

  const readError =
    book.error ??
    last.error ??
    offers.error ??
    rules.error ??
    (side === "Buy" ? balance.error : positions.error) ??
    undefined
  const orderInput: OrderInput = {
    netuid,
    side,
    amount: fromAmount,
    isLimit,
    limit,
    anyPrice,
    book: book.data,
    own: offers.data,
    last: last.data,
    available,
    rules: rules.data,
    unreadable: !!readError,
  }
  const check = checkOrder(orderInput)
  const toAmount = check.gets ?? null

  // The fee of this very order, worked out as the review does, so both show the same number.
  const { trades, orderPrice } = check
  const fee = useSiltQuery(
    [
      "orderFee",
      netuid,
      side,
      stakeTo,
      fromHotkey,
      isLimit,
      `${trades}`,
      `${orderPrice?.n}/${orderPrice?.d}`,
    ],
    async ({ client }) => {
      if (netuid === undefined || !trades || !orderPrice) return null
      const { call } = orderDraft({
        address: "",
        netuid,
        symbol,
        side,
        isLimit,
        trades,
        price: orderPrice,
        stakeTo,
        fromHotkey,
        deposit,
      })
      const rt = await client.runtime()
      return estimateFee(client, rt.composeCall(call.pallet, call.name, call.params))
    },
    { enabled: !!trades && !!orderPrice }
  ).data

  const onMaxFromAmountClick = useCallback(() => {
    if (available !== undefined) setFromAmount(available)
  }, [available])

  // -- The reviewed order: the one way to sign --
  const [order, setOrder] = useState<SwapOrder | null>(null)
  const review = useSiltReview(order?.draft)
  const leftover = useLeftoverStake(order?.fromStake, symbol)
  const [submittedHash, setSubmittedHash] = useState<`0x${string}` | null>(null)

  const gotoForm = useCallback(() => {
    setOrder(null)
    setSwapView("form")
  }, [])

  const reviewOrder = useCallback((order: SwapOrder) => {
    setOrder(order)
    setSwapView("confirm")
  }, [])

  // The transaction holds only the order's number: what that order is comes from the order list.
  const reviewCancel = useCallback(
    (address: string, offerId: bigint, offer?: Offer) => {
      const known = offer ?? offers.data?.find((o) => o.id === offerId)
      const symbol = known && subnets.data?.find((s) => s.netuid === known.netuid)?.symbol
      const alpha = known && (symbol ?? alphaUnit(known.netuid))
      reviewOrder({
        draft: { address, call: cancelOffer(offerId), summary: `Cancel order #${offerId}` },
        details: alpha
          ? [
              [
                t("What it does"),
                known.side === "Buy"
                  ? t("Buys {{symbol}}", { symbol: signingUnit(known.netuid, symbol) })
                  : t("Sells {{symbol}}", { symbol: signingUnit(known.netuid, symbol) }),
              ],
              [t("Price"), rateText(alpha, known.price)],
              [
                t("Not filled yet"),
                `${showAmount(known.amount)} ${known.side === "Buy" ? "SILT" : alpha}`,
              ],
            ]
          : [],
        warnings: [],
      })
    },
    [reviewOrder, offers.data, subnets.data, t]
  )

  const warningsFor = useSwapWarnings()
  const { versus, warnings, priceWarning, ownOrders } = warningsFor({
    ...orderInput,
    symbol,
    check,
  })

  // -- Review: the order is worked out again from a market read at this moment (audit TR-3) --
  const formKey = [client?.endpoint, orderKey, anyPrice, limitText].join(" ")
  const currentFormKey = useRef(formKey)
  currentFormKey.current = formKey
  const [isReading, setIsReading] = useState(false)
  const [reviewProblem, setReviewProblem] = useState<{ key: string; text: string }>()

  const reviewTrade = async () => {
    if (!check.canReview || !fromAddress || !fromTokenId || !toTokenId || netuid === undefined)
      return
    setReviewProblem(undefined)
    setIsReading(true)
    const fresh = await recheckOrder(orderInput, async () => {
      if (!client) throw new Error("Not connected")
      return readMarket({
        own: () => offersOf(client, fromAddress),
        book: () => orderBook(client, netuid),
        last: () => lastPrice(client, netuid),
      })
    }).catch(() => undefined)
    setIsReading(false)

    // Edited or closed while it was being read: that isn't the order any more.
    if (currentFormKey.current !== formKey) return
    if (!fresh)
      return setReviewProblem({
        key: formKey,
        text: t("The order book can't be read right now, so this can't be reviewed. Try again."),
      })
    if (fresh.changed) {
      book.refetch()
      offers.refetch()
      last.refetch()
    }

    const now = fresh.check
    if (!now.canReview || !now.trades || !now.orderPrice || now.gets === undefined)
      return setReviewProblem({
        key: formKey,
        text: t("The order book just changed. Look at the order again before you review it."),
      })
    const {
      details,
      confirmWarnings,
      ownOrders: ownNow,
    } = warningsFor({
      ...orderInput,
      ...fresh.market,
      symbol,
      check: now,
      changed: fresh.changed,
    })
    reviewOrder({
      draft: orderDraft({
        address: fromAddress,
        netuid,
        // Activity keeps this line alone, so the subnet's number stands by its ticker
        symbol: signingUnit(netuid, symbol),
        side,
        isLimit,
        trades: now.trades,
        price: now.orderPrice,
        stakeTo,
        fromHotkey,
        deposit,
      }),
      side,
      trade: {
        fromTokenId,
        toTokenId,
        fromAmount: now.trades,
        toAmount: now.gets,
        symbol,
        isLimit,
      },
      fromStake: stakeSold({ side, address: fromAddress, hotkey: fromHotkey, netuid, check: now }),
      details,
      warnings: confirmWarnings,
      ownOrders: ownNow,
    })
  }

  const gotoSubmitted = useCallback((hash: `0x${string}`) => {
    setSubmittedHash(hash)
    setSwapView("submitted")
  }, [])

  // True when stateInit requests token pre-selection but the subnets haven't loaded yet
  const isInitializing = Boolean(
    (stateInit?.fromTokenId || stateInit?.toTokenId) && !fromAssetIds && !subnets.error
  )

  return {
    fromTokenId,
    setFromTokenId,
    toTokenId,
    setToTokenId,
    fromAmount,
    setFromAmount,
    fromText,
    setFromText,
    onMaxFromAmountClick,
    fromAddress,
    setFromAddress,
    reverse,
    fromAssetIds,
    toAssetIds,
    isInitializing,
    /** why no market can be shown: undefined while loading or when there are some */
    marketsError: subnets.error?.message,
    hasNoMarkets: subnets.data?.length === 0,

    side,
    netuid,
    symbol,
    position,
    book,
    last,
    rules: rules.data,
    available,
    toBalance,
    isLimit,
    setIsLimit,
    limitText,
    setLimitText,
    limit,
    deposit,
    fromHotkey,
    setFromHotkey,
    stakeTo,
    setStakeTo,
    anyPrice,
    setAnyPrice,
    check,
    toAmount,
    fee,
    readError,
    versus,
    warnings,
    priceWarning,
    ownOrders,

    order,
    review,
    leftover,
    reviewTrade,
    isReading,
    reviewProblem: reviewProblem?.key === formKey ? reviewProblem.text : undefined,
    reviewCancel,
    swapView,
    gotoForm,
    submittedHash,
    gotoSubmitted,
  }
}
