// SPDX-License-Identifier: GPL-3.0-or-later
// Silt's native order book: SILT against each subnet's alpha. There are no pools and no swaps;
// every price is an offer someone placed. (Order book design credits Stellar's DEX.)
import { useEffect, useMemo, useState } from "react"
import { cancelOffer, placeOffer } from "../chain/calls"
import type { Book, Level } from "../chain/reads"
import { formatAmount, formatPrice, parseAmount, priceToFraction } from "../chain/units"
import {
  useBalance,
  useBook,
  useCurrentAccount,
  useHotkeys,
  useLastPrice,
  useMarketRules,
  useOffers,
  usePositions,
  useSubnets,
} from "../hooks"
import {
  type ActionDraft,
  Amount,
  Banner,
  Button,
  Card,
  cx,
  Empty,
  Field,
  Input,
  ReviewPanel,
  Row,
  Screen,
  Select,
  shorten,
  Tabs,
} from "../ui"

type Side = "Buy" | "Sell"

/** The worst price needed to fill `amount` from the book's opposite side (buy: SILT, sell: alpha). */
function takePrice(book: Book | undefined, side: Side, amount: bigint) {
  const levels = side === "Buy" ? book?.asks : book?.bids
  if (!levels?.length) return undefined
  let left = amount
  for (const l of levels) {
    // Asks hold alpha; a buyer spends SILT = alpha × price. Bids hold SILT; a seller gives alpha = SILT / price.
    const capacity =
      side === "Buy"
        ? (l.amount * BigInt(l.price.n)) / BigInt(l.price.d)
        : (l.amount * BigInt(l.price.d)) / BigInt(l.price.n)
    left -= capacity
    if (left <= 0n) return { price: l.price, filled: true }
  }
  return { price: levels[levels.length - 1].price, filled: false }
}

function BookView({
  book,
  symbol,
  onPick,
}: {
  book?: Book
  symbol: string
  onPick: (l: Level) => void
}) {
  if (!book)
    return (
      <Card>
        <span className="text-sm text-sub">Loading the book…</span>
      </Card>
    )
  const row = (l: Level, side: "ask" | "bid") => (
    <button
      type="button"
      key={`${side}-${l.price.n}/${l.price.d}`}
      onClick={() => onPick(l)}
      className="grid w-full grid-cols-3 px-2 py-1 text-right text-xs tabular-nums hover:bg-second"
    >
      <span className={cx("text-left", side === "ask" ? "text-ask" : "text-bid")}>
        {formatPrice(l.price)}
      </span>
      <span>
        {formatAmount(
          side === "ask" ? l.amount : (l.amount * BigInt(l.price.d)) / BigInt(l.price.n)
        )}
      </span>
      <span className="text-sub">{l.offers}</span>
    </button>
  )
  return (
    <Card className="p-2">
      <div className="grid grid-cols-3 px-2 pb-1 text-right text-[10px] text-sub uppercase tracking-wide">
        <span className="text-left">Price SILT</span>
        <span>Size {symbol}</span>
        <span>Offers</span>
      </div>
      {book.asks.length === 0 && <p className="px-2 py-1 text-sub text-xs">No sell offers</p>}
      {[...book.asks].reverse().map((l) => row(l, "ask"))}
      <div className="my-1 border-quiet border-t" />
      {book.bids.map((l) => row(l, "bid"))}
      {book.bids.length === 0 && <p className="px-2 py-1 text-sub text-xs">No buy offers</p>}
    </Card>
  )
}

export function Trade() {
  const account = useCurrentAccount()
  const subnets = useSubnets()
  const [netuid, setNetuid] = useState<number>()
  const book = useBook(netuid)
  const last = useLastPrice(netuid)
  const offers = useOffers(account?.address)
  const rules = useMarketRules()
  const balance = useBalance(account?.address)
  const positions = usePositions(account?.address)
  const hotkeys = useHotkeys(netuid)
  const [side, setSide] = useState<Side>("Buy")
  const [kind, setKind] = useState<"limit" | "take">("limit")
  const [amount, setAmount] = useState("")
  const [price, setPrice] = useState("")
  const [stakeTo, setStakeTo] = useState("")
  const [fromHotkey, setFromHotkey] = useState("")
  const [draft, setDraft] = useState<ActionDraft>()

  useEffect(() => {
    if (netuid === undefined && subnets.data?.length) setNetuid(subnets.data[0].netuid)
  }, [subnets.data, netuid])
  useEffect(() => {
    if (!stakeTo && hotkeys.data?.length) setStakeTo(hotkeys.data[0].hotkey)
  }, [hotkeys.data, stakeTo])

  const symbol =
    subnets.data?.find((s) => s.netuid === netuid)?.symbol ??
    (netuid === undefined ? "alpha" : `SN${netuid}`)
  const position = positions.data?.find((p) => p.netuid === netuid)
  const sellFrom = fromHotkey
    ? (position?.staked.find((s) => s.hotkey === fromHotkey)?.amount ?? 0n)
    : (position?.free ?? 0n)
  const available = side === "Buy" ? (balance.data?.free ?? 0n) : sellFrom

  const parsed = useMemo(() => {
    try {
      return amount ? parseAmount(amount) : undefined
    } catch {
      return null
    }
  }, [amount])
  const take = parsed ? takePrice(book.data, side, parsed) : undefined
  const limit = useMemo(() => {
    if (kind === "take") return take?.price
    try {
      return price ? priceToFraction(price) : undefined
    } catch {
      return null
    }
  }, [kind, price, take])

  if (!account) return null
  const myOffers = (offers.data ?? []).filter((o) => o.netuid === netuid)

  if (draft)
    return (
      <Screen title="Trade" back="/trade">
        <ReviewPanel
          account={account}
          draft={draft}
          onClose={() => setDraft(undefined)}
          onDone={() => setAmount("")}
        />
      </Screen>
    )

  const tooSmall = parsed && rules.data && parsed < rules.data.minOffer
  if (netuid === undefined)
    return (
      <Screen title="Trade">
        {subnets.error ? (
          <Banner kind="error">Can't read the markets: {subnets.error.message}</Banner>
        ) : subnets.data ? (
          <Empty>No markets yet. Each subnet gets a market once it is registered.</Empty>
        ) : (
          <span className="text-sm text-sub">Loading the markets…</span>
        )}
      </Screen>
    )
  return (
    <Screen title="Trade">
      <Field label="Market">
        <Select value={netuid ?? ""} onChange={(e) => setNetuid(Number(e.target.value))}>
          {subnets.data?.map((s) => (
            <option key={s.netuid} value={s.netuid}>
              {s.glyph} {s.symbol}/SILT · {s.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex items-center justify-between text-xs">
        <span className="text-sub">Last trade</span>
        <span className="font-semibold">
          {last.data ? `${formatPrice(last.data)} SILT per ${symbol}` : "No trades yet"}
        </span>
      </div>
      <BookView
        book={book.data}
        symbol={symbol}
        onPick={(l) => {
          setKind("limit")
          setPrice(String(formatPrice(l.price)))
        }}
      />

      <Tabs
        value={side}
        onChange={setSide}
        options={[
          ["Buy", `Buy ${symbol}`],
          ["Sell", `Sell ${symbol}`],
        ]}
      />
      <Tabs
        value={kind}
        onChange={setKind}
        options={[
          ["limit", "Limit"],
          ["take", "Take best offers"],
        ]}
      />
      {side === "Sell" && (
        <Field label="Sell from">
          <Select value={fromHotkey} onChange={(e) => setFromHotkey(e.target.value)}>
            <option value="">Free alpha ({formatAmount(position?.free ?? 0n)})</option>
            {position?.staked.map((s) => (
              <option key={s.hotkey} value={s.hotkey}>
                Staked with {shorten(s.hotkey)} ({formatAmount(s.amount)})
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field
        label={side === "Buy" ? "Spend (SILT)" : `Sell (${symbol})`}
        hint={
          <>
            Available: <Amount grains={available} unit={side === "Buy" ? "SILT" : symbol} />
          </>
        }
        error={
          parsed === null
            ? "Enter an amount such as 1.5"
            : parsed !== undefined && parsed > available
              ? "More than you have"
              : tooSmall
                ? `The smallest offer is ${formatAmount(rules.data!.minOffer)}`
                : undefined
        }
      >
        <Input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          placeholder="0.0"
        />
      </Field>
      {kind === "limit" ? (
        <Field
          label={`Price (SILT per ${symbol})`}
          error={limit === null ? "Enter a price above 0, such as 0.25" : undefined}
        >
          <Input
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            inputMode="decimal"
            placeholder={last.data ? formatPrice(last.data) : "0.0"}
          />
        </Field>
      ) : (
        <Banner kind={take ? (take.filled ? "info" : "warn") : "warn"}>
          {!parsed
            ? "Enter an amount to see the price."
            : !take
              ? `No ${side === "Buy" ? "sell" : "buy"} offers to take.`
              : take.filled
                ? `Fills up to ${formatPrice(take.price)} SILT per ${symbol}.`
                : `The visible book can't fill it all. What is left rests on the book at ${formatPrice(take.price)}; cancel it below if you like.`}
        </Banner>
      )}
      {side === "Buy" && (
        <Field label="Bought alpha goes to" hint="Staked by default. Choose Free to keep it free.">
          <Select value={stakeTo} onChange={(e) => setStakeTo(e.target.value)}>
            {hotkeys.data?.map((h) => (
              <option key={h.hotkey} value={h.hotkey}>
                Stake with {shorten(h.hotkey)} ({formatAmount(h.stake)} {symbol} staked)
              </option>
            ))}
            <option value="">Free (or your auto-stake validator)</option>
          </Select>
        </Field>
      )}
      <Button
        disabled={!parsed || parsed > available || !limit || !!tooSmall || netuid === undefined}
        onClick={() => {
          const value = parsed!
          const p = limit!
          setDraft({
            call: placeOffer({
              netuid: netuid!,
              side,
              amount: value,
              price: p,
              stakeTo: stakeTo || null,
              fromHotkey: fromHotkey || null,
              rest: true,
            }),
            summary: `${side} ${symbol} on SN${netuid}: ${formatAmount(value)} ${side === "Buy" ? "SILT" : symbol} at ${formatPrice(p)}`,
            lines: [
              ["Order", `${side} ${symbol} · ${kind === "limit" ? "limit" : "take best offers"}`],
              [
                side === "Buy" ? "Spend" : "Sell",
                <Amount key="a" grains={value} unit={side === "Buy" ? "SILT" : symbol} />,
              ],
              ["Price limit", `${formatPrice(p)} SILT per ${symbol}`],
              ...(side === "Buy"
                ? [
                    ["Alpha goes to", stakeTo ? `staked with ${shorten(stakeTo)}` : "free"] as [
                      string,
                      string,
                    ],
                  ]
                : []),
              [
                "If not filled",
                `rests on the book (deposit ${rules.data ? formatAmount(rules.data.offerDeposit) : "…"} SILT, returned on fill or cancel)`,
              ],
            ],
            spendSilt:
              side === "Buy"
                ? value + (rules.data?.offerDeposit ?? 0n)
                : (rules.data?.offerDeposit ?? 0n),
          })
        }}
      >
        Review order
      </Button>

      <h2 className="mt-2 font-semibold text-sub text-xs uppercase tracking-wide">
        My orders on SN{netuid}
      </h2>
      {myOffers.length === 0 ? (
        <Empty>No open orders.</Empty>
      ) : (
        myOffers.map((o) => (
          <Card key={String(o.id)} className="flex items-center gap-3">
            <div className="flex flex-1 flex-col text-sm">
              <span className={o.side === "Buy" ? "text-bid" : "text-ask"}>
                {o.side} {symbol} at {formatPrice(o.price)}
              </span>
              <span className="text-sub text-xs">
                {formatAmount(o.amount)} {o.side === "Buy" ? "SILT" : symbol} left · #{String(o.id)}
              </span>
            </div>
            <Button
              kind="secondary"
              className="h-9"
              onClick={() =>
                setDraft({
                  call: cancelOffer(o.id),
                  summary: `Cancel order #${o.id}`,
                  lines: [
                    ["Cancel", `${o.side} ${symbol} at ${formatPrice(o.price)}`],
                    [
                      "Returns",
                      `${formatAmount(o.amount)} ${o.side === "Buy" ? "SILT" : symbol} and the deposit`,
                    ],
                  ],
                })
              }
            >
              Cancel
            </Button>
          </Card>
        ))
      )}
      <Row label="Order book">Silt's native book; there are no pools.</Row>
    </Screen>
  )
}
