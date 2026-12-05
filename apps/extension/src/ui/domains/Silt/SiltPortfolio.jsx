import { encodeAddress } from "@polkadot/util-crypto"
import { CopyIcon, InfoIcon, PlusIcon, SendIcon, SettingsIcon } from "@talismn/icons"
import { PortfolioHeaderCard } from "@ui/domains/Portfolio/DashboardPortfolioHeader"
import { Action as DashboardAction } from "@ui/apps/dashboard/DashboardTopActions"
import { Action as PopupAction } from "@ui/apps/popup/components/TopActions"
import { IS_POPUP } from "@ui/util/constants"
import { api } from "@ui/api"
import { Button } from "@ui/components/Button"
import { CopyToClipboardLinkButton } from "@ui/components/CopyToClipboardLinkButton"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { AccountIcon } from "@ui/domains/Account/AccountIcon"
import { TextQrCode } from "@ui/domains/CopyAddress/TextQrCode"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import {
  connect,
  forgetPending,
  formatUnits,
  ledgerView,
  networkKey,
  networkPresets,
  prepare,
  submit,
} from "./ledger"
import { orderPageView, turnOrderPage } from "./chain/network.js"
import { createSiltAccount, useSiltSelection } from "./selection"

const PortfolioAction = IS_POPUP ? PopupAction : DashboardAction
const analyticsPage = {
  container: IS_POPUP ? "Popup" : "Fullscreen",
  feature: "Portfolio",
  featureVersion: 2,
  page: "Portfolio Home",
}
const qrOptions = { imageSize: 0 }
const areas = [
  "overview",
  "receive",
  "send",
  "markets",
  "stake",
  "plans",
  "rewards",
  "network",
  "activity",
]
const options = {
  markets: { buy: "Buy now", bid: "Place bid", ask: "Place ask", cancelOrder: "Cancel order" },
  plans: { configure: "Set purchase plan", cancel: "Cancel purchase plan" },
  native: {
    nominate: "Nominate validator",
    setPayee: "Change reward destination",
    unbond: "Unstake nominated SILT",
    withdraw: "Collect unlocked SILT",
    unbondSelf: "Unstake validator self-bond",
  },
  alpha: { delegate: "Stake subnet alpha", undelegate: "Unstake subnet alpha" },
}
const empty = {
  amount: "",
  destination: "",
  limit: "",
  to: "",
  orderId: "",
  percent: "",
  cap: "",
  validator: "",
  feeMode: "auto",
  feeTicker: "",
}
const human = (error) => (error instanceof Error ? error.message : String(error))

function Field({ label, id, value, onChange, ...props }) {
  return (
    <label className="flex flex-col gap-3 text-sm text-body-secondary" htmlFor={id}>
      {label}
      <FormFieldInputText
        small
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      />
    </label>
  )
}
function Select({ label, id, value, onChange, choices, required = false }) {
  return (
    <label className="flex flex-col gap-3 text-sm text-body-secondary" htmlFor={id}>
      {label}
      <select
        className="h-24 rounded bg-field px-6 text-body"
        id={id}
        value={value}
        required={required}
        onChange={(event) => onChange(event.target.value)}
      >
        {choices.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}
function Rows({ entries }) {
  return (
    <dl className="flex flex-col divide-y divide-grey-800">
      {entries.map(([label, value, explanation]) => (
        <div key={label} className="flex items-baseline justify-between gap-8 py-4 text-sm">
          <dt className="flex items-center gap-2 text-body-secondary">
            {label}
            {explanation && (
              <Tooltip>
                <TooltipTrigger
                  type="button"
                  aria-label={`About ${label.toLowerCase()}`}
                  className="inline-flex size-12 shrink-0 items-center justify-center rounded-sm hover:text-body focus-visible:outline"
                >
                  <InfoIcon aria-hidden="true" className="size-7" />
                </TooltipTrigger>
                <TooltipContent><span className="block max-w-112">{explanation}</span></TooltipContent>
              </Tooltip>
            )}
          </dt>
          <dd className="min-w-0 break-all text-right">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Network({ onConnected }) {
  const [endpoint, setEndpoint] = useState(networkPresets[0].endpoint),
    [pin, setPin] = useState(networkPresets[0].genesis || ""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false)
  const preset = networkPresets.find((item) => item.endpoint === endpoint || item.endpoint === endpoint + "/")
  const chooseEndpoint = (value) => {
    setError("")
    setEndpoint(value)
    setPin(networkPresets.find((item) => item.endpoint === value)?.genesis || "")
  }
  useEffect(() => {
    let active = true
    chrome.storage.local.get(networkKey).then((saved) => {
      if (active && saved[networkKey]) {
        setEndpoint(saved[networkKey].endpoint)
        setPin(saved[networkKey].genesis)
      }
    })
    return () => {
      active = false
    }
  }, [])
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={async (event) => {
        event.preventDefault()
        setBusy(true)
        setError("")
        try {
          await connect(endpoint, pin)
          onConnected()
        } catch (error) {
          setError(human(error))
        } finally {
          setBusy(false)
        }
      }}
    >
      <h2 className="font-bold text-lg">Silt network</h2>
      <Select label="Network" id="silt-network-preset" value={preset?.endpoint || "custom"}
        choices={[...networkPresets.map((item) => [item.endpoint, item.name]), ["custom", "Custom local node"]]}
        onChange={(value) => chooseEndpoint(value === "custom" ? "" : value)} />
      <Field
        id="silt-endpoint"
        label="RPC endpoint"
        value={endpoint}
        onChange={chooseEndpoint}
        required
      />
      <Field
        id="silt-genesis"
        label="Genesis hash"
        value={pin}
        placeholder="Use the saved hash, or read it on first local connection"
        onChange={setPin}
        readOnly={Boolean(preset?.genesis)}
      />
      <p className="text-sm text-body-secondary">
        The genesis hash identifies the chain. The wallet remembers it separately for each endpoint.
      </p>
      <p className="text-sm text-body-secondary">
        The node receives the public addresses you look up. A public endpoint can also see your IP address.
      </p>
      <Button primary small type="submit" id="silt-connect" processing={busy}>
        Connect network
      </Button>
      {error && (
        <p role="alert" className="text-alert-error">
          {error}
        </p>
      )}
    </form>
  )
}

function OrderPage({ book, section, children }) {
  const [navigation, setNavigation] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const page = orderPageView(book, section, navigation)
  async function turn(forward) {
    setPending(true)
    setError("")
    try {
      setNavigation(await turnOrderPage(book, section, navigation, forward))
    } catch (err) {
      setError(human(err))
    } finally {
      setPending(false)
    }
  }
  return <>
    {children(page?.page)}
    {page && (page.previous || page.next) && <div className="mt-2 text-xs">
      <p className="text-body-secondary">{page.label}</p>
      <div className="flex gap-3">
        <button type="button" disabled={pending || !page.previous} onClick={() => turn(false)}>Previous</button>
        <button type="button" disabled={pending || !page.next} onClick={() => turn(true)}>Next</button>
      </div>
    </div>}
    {error && <p role="alert" className="text-xs text-alert-error">{error}</p>}
  </>
}

function MarketDepth({ book, ticker }) {
  if (!book) return null
  return (
    <div className="grid grid-cols-2 gap-8">
      {[["Bids","Buy",book.bids],["Asks","Sell",book.asks]].map(([label, section, firstLevels]) => (
        <section key={[book.genesis, book.account, ticker, section].join("/")}>
          <h3 className="font-bold text-body-secondary">{label}</h3>
          <OrderPage book={book} section={section}>{(page) => {
            const levels = page?.levels || firstLevels.slice(0,5)
            return levels.length ? (
              <table className="w-full text-left text-xs">
                <thead><tr><th>SILT / {ticker}</th><th>{book.pages ? "Size on page" : "Size"}</th></tr></thead>
                <tbody>{levels.map((level) => (
                  <tr key={String(level.price)}><td>{formatUnits(level.price)}</td><td>{formatUnits(level.quantity)}</td></tr>
                ))}</tbody>
              </table>
            ) : <p className="text-xs text-body-disabled">No funded {label.toLowerCase()}</p>
          }}</OrderPage>
        </section>
      ))}
    </div>
  )
}

function OpenOrderPicker({ book, ticker, value, onChange }) {
  const [byId, setById] = useState(false)
  return <>
    {book?.pages && <button className="text-left text-sm underline" type="button" onClick={() => {
      setById(!byId)
      onChange("")
    }}>{byId ? "Browse open orders" : "Enter order ID"}</button>}
    {byId && book?.pages ? (
      <Field label="Open order ID" id="silt-order-id" value={value} onChange={onChange}
        inputMode="numeric" maxLength={20} pattern="[1-9][0-9]{0,19}" required />
    ) : <OrderPage book={book} section="Own">{(page) => {
      const orders = page?.rows || book?.ownOrders || []
      return <Select label="Open order" id="silt-order-id" required
        value={orders.some((o) => String(o.id) === value) ? value : ""}
        choices={[
          ["", "Choose order"],
          ...orders.map((o) => [
            String(o.id), "#" + o.id + " · " + o.side + " " + formatUnits(o.quantity) +
              " " + ticker + " @ " + formatUnits(o.price) + " SILT",
          ]),
        ]} onChange={onChange}
      />
    }}</OrderPage>}
  </>
}

function SiltAccountView({ account, available, classicalAddresses, area, go, setAccount }) {
  const [ticker, setTicker] = useState(""),
    [subnetCursors, setSubnetCursors] = useState([null]),
    [validatorCursors, setValidatorCursors] = useState([null])
  const [view, setView] = useState(null),
    [reading, setReading] = useState(true),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0)
  const [selectedOp, setOp] = useState(""),
    [form, setForm] = useState(empty),
    [review, setReview] = useState(null),
    [busy, setBusy] = useState(false)
  const password = useRef(null),
    active = useRef(false),
    gate = useRef(false)
  const [receiptTracking, setReceiptTracking] = useState(false),
    [readError, setReadError] = useState("")
  const historical = classicalAddresses.has(account.address)
  const watchOnly = account.type === "watch-only" || historical
  const address = account.address,
    kind = { send: "transfer", markets: "trade", stake: "stake", plans: "plan" }[area]
  const symbol = ticker || (area === "send" || area === "stake" ? "SILT" : view?.asset || "")
  const modes = area === "stake" ? options[symbol === "SILT" ? "native" : "alpha"] : options[area]
  const availableModes = Object.entries(modes || {}).filter(([action]) =>
    (action !== "setPayee" || view?.stake?.canChoosePayee &&
      (BigInt(view.stake.bonded) > 0n || BigInt(view.stake.nominated) > 0n)) &&
    (action !== "withdraw" || !view?.stake?.instantExit || BigInt(view.stake.withdrawable) > 0n))
  const operation = availableModes.some(([action]) => action === selectedOp)
    ? selectedOp : availableModes[0]?.[0] || "transfer"
  const showPayee = symbol === "SILT" && view?.stake?.canChoosePayee && ["nominate","setPayee"].includes(operation)
  const destination = showPayee ? form.destination || view.stake.rewardDestination : null
  const validators = view?.stake?.validators || []
  const validator = validators.some((v) => v.account === form.validator)
    ? form.validator
    : validators[0]?.account || ""
  const displayedTokens = view?.tokens?.tickers || []
  const tickers =
    area === "stake" || area === "send" ? ["SILT", ...displayedTokens] : displayedTokens
  const subnetCursor = subnetCursors.at(-1),
    validatorCursor = validatorCursors.at(-1)
  const reloadView = () => setReload((n) => n + 1)

  useLayoutEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  useEffect(() => {
    if (area === "network") {
      setReading(false)
      return
    }
    let current = true,
      loading = false
    async function read() {
      if (loading) return
      loading = true
      try {
        const next = await ledgerView(address, area, ticker, subnetCursor, validatorCursor)
        if (current) {
          setView(next)
          setReadError("")
          setReading(false)
          setReceiptTracking(false)
        }
      } catch (error) {
        if (current) {
          setView(null)
          setReading(false)
          setReadError(human(error))
        }
      } finally {
        loading = false
      }
    }
    void read()
    const timer = setInterval(() => {
      if (!document.hidden && !review && !gate.current) void read()
    }, 4500)
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [address, area, ticker, subnetCursor, validatorCursor, reload, review])

  function changeAsset(value) {
    setTicker(value)
    setOp("")
    setForm(empty)
    setValidatorCursors([null])
    setView(null)
    setReading(true)
    setError("")
  }
  function pageAssets(next) {
    setTicker("")
    setForm(empty)
    setView(null)
    setReading(true)
    setValidatorCursors([null])
    setSubnetCursors(next)
  }
  function update(field) {
    return (value) => {
      setError("")
      setForm((old) => ({ ...old, [field]: value }))
    }
  }
  async function reviewAction(event) {
    event.preventDefault()
    if (watchOnly || !view || gate.current || view.pending || receiptTracking) return
    gate.current = true
    setBusy(true)
    setError("")
    try {
      const checked = await prepare(
        view,
        address,
        {
          ...form,
          kind,
          ticker: symbol,
          operation,
          validator: ["nominate", "delegate", "undelegate"].includes(operation) ? validator : null,
          destination,
          after: validatorCursor,
        },
        classicalAddresses
      )
      if (active.current) setReview(checked)
    } catch (error) {
      if (active.current) setError(human(error))
    } finally {
      gate.current = false
      if (active.current) setBusy(false)
    }
  }
  async function sign(event) {
    event.preventDefault()
    if (watchOnly || gate.current || !review || !password.current) return
    gate.current = true
    setBusy(true)
    setError("")
    const secret = password.current.value
    password.current.value = ""
    try {
      await submit(
        review,
        secret,
        (...args) => api.siltSign(...args),
        () => active.current
      )
      if (active.current) {
        setReview(null)
        setReceiptTracking(true)
        reloadView()
      }
    } catch (error) {
      if (active.current) {
        setError(human(error))
        setReview(null)
        reloadView()
      }
    } finally {
      gate.current = false
      if (active.current) setBusy(false)
    }
  }
  const setArea = (name) => {
    if (!busy) go(name)
  }
  const assetPager = (subnetCursors.length > 1 || view?.tokens.next) && (
    <div className="flex gap-4">
      <Button
        small
        disabled={subnetCursors.length === 1}
        onClick={() => pageAssets(subnetCursors.slice(0, -1))}
      >
        Previous tokens
      </Button>
      <Button
        small
        disabled={!view?.tokens.next}
        onClick={() => pageAssets([...subnetCursors, view.tokens.next])}
      >
        More tokens
      </Button>
    </div>
  )

  return (
    <div id="silt-portfolio" className="flex w-full min-w-0 flex-col gap-8">
      <PortfolioHeaderCard address={address} className={IS_POPUP ? "h-64! p-6!" : undefined}>
        <div className="relative z-1 flex w-full flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 grow items-center gap-4">
              <AccountIcon address={address} className="shrink-0 text-xl" />
              <select
                aria-label="Silt account"
                title={account.name || "Silt account"}
                className="min-w-0 max-w-full truncate bg-transparent font-bold"
                value={address}
                onChange={(e) => setAccount(e.target.value)}
              >
                {available.map((a) => (
                  <option className="bg-black" key={a.address} value={a.address}>
                    {a.name || "Silt account"}
                  </option>
                ))}
              </select>
              {watchOnly && (
                <span id="silt-watch-only" className="shrink-0 text-sm text-body-secondary">
                  {historical ? "Historical · read only" : "Watch only"}
                </span>
              )}
            </div>
            <div className="flex shrink-0 gap-6">
              <button
                type="button"
                aria-label="Create or import account"
                onClick={createSiltAccount}
              >
                <PlusIcon />
              </button>
              <button
                id="silt-network"
                type="button"
                aria-label="Silt network settings"
                onClick={() => setArea("network")}
              >
                <SettingsIcon />
              </button>
            </div>
          </div>
          <div className="flex items-baseline gap-4">
            <strong id="silt-balance" className="font-bold text-3xl">
              {view ? formatUnits(view.wallet.free) : "—"}
            </strong>
            <span className="text-body-secondary">SILT</span>
          </div>
        </div>
        <div className="z-1 flex gap-4">
          <PortfolioAction
            id="silt-send"
            analyticsPage={analyticsPage}
            analyticsName="Goto"
            label="Send"
            icon={SendIcon}
            disabled={watchOnly || busy}
            disabledReason={watchOnly ? "Watch-only account" : undefined}
            onClick={() => setArea("send")}
          />
          <PortfolioAction
            id="silt-receive"
            analyticsPage={analyticsPage}
            analyticsName="Goto"
            label={historical ? "Address" : "Receive"}
            icon={CopyIcon}
            disabled={busy}
            onClick={() => setArea("receive")}
          />
        </div>
      </PortfolioHeaderCard>

      <div
        className="flex flex-wrap gap-x-7 gap-y-3 border-b border-grey-800 pb-3"
        aria-label="Silt portfolio pages"
      >
        {[
          ["overview", "Assets"],
          ["markets", "Markets"],
          ["stake", "Staking"],
          ["plans", "Plans"],
          ["rewards", "Rewards"],
        ].map(([id, label]) => (
          <button
            type="button"
            id={"silt-" + id}
            key={id}
            aria-current={area === id ? "page" : undefined}
            className={area === id ? "font-bold text-body" : "text-body-secondary hover:text-body"}
            onClick={() => setArea(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {area === "network" ? (
        <Network onConnected={() => setArea("overview")} />
      ) : area === "receive" ? (
        <section className="flex flex-col items-center gap-6 rounded bg-grey-900 p-8">
          <h2 className="font-bold text-lg">{historical ? "Historical address" : "Receive on Silt"}</h2>
          {!historical && <div className="size-80 overflow-hidden rounded bg-white p-3">
            <TextQrCode data={address} image="" imageOptions={qrOptions} />
          </div>}
          <div id="silt-address" className="max-w-full break-all text-center font-mono text-sm">
            {address}
          </div>
          {!historical && <CopyToClipboardLinkButton data={address} />}
          {historical && (
            <p className="text-sm text-body-secondary">
              This classical address is read only. Keep its backup for the original network.
              Use an ML-DSA-65 account for new deposits.
            </p>
          )}
          {account.type === "watch-only" && !historical && (
            <p className="text-sm text-body-secondary">This watched address does not identify its signing method. Confirm the owner uses ML-DSA-65 before sending funds.</p>
          )}
          {account.curve === "silt-ml-dsa-65" && (
            <p className="text-sm text-body-secondary">Signed with quantum-resistant ML-DSA-65.</p>
          )}
          {account.siltLinkedAddress && (
            <details className="w-full">
              <summary className="text-sm text-body-secondary">Linked Bittensor identity</summary>
              <div className="break-all text-sm">{account.siltLinkedAddress}</div>
            </details>
          )}
        </section>
      ) : (
        <>
          {!view && (
            <div className="flex flex-col gap-4">
              <p className="text-body-secondary">
                {reading
                  ? "Reading the network…"
                  : "Connect to a Silt node to view your balance."}
              </p>
              {!reading && (
                <Button small onClick={() => setArea("network")}>
                  Connect network
                </Button>
              )}
            </div>
          )}
          {view && (
            <>
              <div className="text-xs text-body-secondary">
                {view.snap.name} · {view.snap.provisional ? "Mined" : "Finalized"} · Block{" "}
                {view.snap.height.toLocaleString()}
              </div>
              {area === "overview" && (
                <>
                  <Rows
                    entries={[
                      ["Free balance", formatUnits(view.wallet.free) + " SILT",
                        "SILT available to transfer, trade, stake, or pay fees."],
                      ["Bonded", formatUnits(view.wallet.bonded) + " SILT",
                        "Your own SILT staked to run a chain validator."],
                      ["Nominated", formatUnits(view.wallet.nominated) + " SILT",
                        "Your SILT staked in support of chain validators you selected."],
                      ...(view.wallet.unlocking > 0n
                        ? [["Unbonding", formatUnits(view.wallet.unlocking) + " SILT",
                            "SILT in an existing unstaking queue. Open Staking to check how much you can collect."]]
                        : []),
                      ...(!view.snap.pos || view.wallet.immature > 0n
                        ? [["Pending mining rewards", formatUnits(view.wallet.immature) + " SILT",
                            "All rewards this address has earned from mining that are still waiting to enter its free balance."]]
                        : []),
                      ...(view.wallet.nextMiningReward
                        ? [["Next unlock", `${formatUnits(view.wallet.nextMiningReward.amount)} SILT at block ${view.wallet.nextMiningReward.height.toLocaleString()}`,
                            "This mining reward enters your free balance automatically when the chain reaches the indicated block."]]
                        : []),
                    ]}
                  />
                  {displayedTokens.length > 0 && (
                    <>
                      <Select
                        id="silt-ticker"
                        label="Subnet token"
                        value={view.asset}
                        choices={displayedTokens.map((t) => [t, t])}
                        onChange={changeAsset}
                      />
                      {view.book && (
                        <Rows
                          entries={[
                            [
                              view.asset + " free balance",
                              formatUnits(view.book.balance) + " " + view.asset,
                              "Tokens available to transfer, trade, or stake in this subnet.",
                            ],
                          ]}
                        />
                      )}
                    </>
                  )}
                  {assetPager}
                </>
              )}
              {view.pending || receiptTracking ? (
                <p role="status" id="silt-receipt">
                  Waiting for a finalized transaction receipt.
                </p>
              ) : (
                view.receipt && (
                  <p role="status" id="silt-receipt" className="break-words text-sm">
                    {view.receipt.error || "Transaction finalized"} · Block {view.receipt.height}
                    {view.receipt.fee != null &&
                      " · Fee " + formatUnits(view.receipt.fee) + " SILT"}
                    {view.receipt.feeTicker &&
                      " · Sold " +
                        formatUnits(view.receipt.assetSold) +
                        " " +
                        view.receipt.feeTicker}
                  </p>
                )
              )}
              {area === "activity" && view.pending && (
                <details>
                  <summary>Pending transaction</summary>
                  <p className="break-all text-sm">{view.pending.extrinsic_hash}</p>
                  <p className="text-sm text-body-secondary">
                    A submitted transaction can still finalize after you stop tracking it. Check
                    this account before sending again.
                  </p>
                  <Button
                    small
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true)
                      try {
                        await forgetPending(view.snap.genesis, address, view.pending)
                        reloadView()
                      } catch (e) {
                        setError(human(e))
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
                    Stop tracking this transaction
                  </Button>
                </details>
              )}
              {area === "activity" && !view.pending && !view.receipt && (
                <p className="text-body-secondary">
                  No Silt transaction receipts for this account on this device.
                </p>
              )}
              {review ? (
                <form onSubmit={sign} className="flex flex-col gap-5 rounded bg-grey-900 p-6">
                  <h2 className="font-bold text-lg">Review transaction</h2>
                  <Rows entries={review.rows} />
                  <label htmlFor="silt-password" className="text-sm">
                    Wallet password
                  </label>
                  <FormFieldInputText
                    ref={password}
                    small
                    id="silt-password"
                    type="password"
                    autoComplete="off"
                    required
                  />
                  <div className="flex gap-4">
                    <Button id="silt-confirm" primary small processing={busy} type="submit">
                      Sign and submit
                    </Button>
                    <Button small disabled={busy} onClick={() => setReview(null)}>
                      Back
                    </Button>
                  </div>
                </form>
              ) : (
                ["markets", "send", "stake", "plans", "rewards"].includes(area) && (
                  <>
                    {tickers.length > 0 && (
                      <Select
                        label="Asset"
                        id="silt-ticker"
                        value={symbol}
                        choices={tickers.map((t) => [t, t])}
                        onChange={changeAsset}
                      />
                    )}
                    {assetPager}
                    {area === "markets" && <MarketDepth book={view.book} ticker={symbol} />}
                    {area === "markets" && view.book?.pages && operation === "buy" && (
                      <p className="text-sm text-body-secondary">
                        One buy checks up to 1,024 asks, skips yours, and can fill up to 256 other orders.
                        Review the full cost before signing.
                      </p>
                    )}
                    {!view.snap.pos && (
                      <p className="text-body-secondary">
                        The wallet opens signing after the first finalized NPoS block. During mining,
                        use siltcli to manage SILT.
                      </p>
                    )}
                    {area === "rewards" && view.rewards && (
                      <Rows
                        entries={[
                          ["Miner emissions", formatUnits(view.rewards.amount) + " " + symbol],
                          ["Task bounties", formatUnits(view.rewards.bounties) + " " + symbol],
                          ["Finalized blocks", view.rewards.start + "–" + view.rewards.end],
                          [
                            "Coverage",
                            view.rewards.complete ? "Complete in this range" : "Lower bound",
                          ],
                        ]}
                      />
                    )}
                    {area === "plans" && view.plan && (
                      <Rows
                        entries={[
                          ["Current plan", view.plan.bps / 100 + "% into " + view.plan.ticker],
                          ["Reserved", formatUnits(view.plan.pending) + " SILT"],
                        ]}
                      />
                    )}
                    {area === "stake" && view.stake?.active != null && (
                      <Rows
                        entries={[
                          ["Active backing", formatUnits(view.stake.active) + " SILT"],
                          ["Staking rewards", view.stake.rewardDestination === "Staked" ? "Automatically restake" : "Free balance"],
                          ...(!view.stake.instantExit || BigInt(view.stake.withdrawable) > 0n
                            ? [["Available to collect", formatUnits(view.stake.withdrawable) + " SILT"]]
                            : []),
                        ]}
                      />
                    )}
                    {kind &&
                    !watchOnly &&
                    view.snap.pos &&
                    (tickers.length || (area === "plans" && view.plan)) ? (
                      <form className="flex flex-col gap-5" onSubmit={reviewAction}>
                        {modes && (
                          <Select
                            id="silt-operation"
                            label="Action"
                            value={operation}
                            choices={availableModes}
                            onChange={(value) => {
                              setOp(value)
                              setError("")
                            }}
                          />
                        )}
                        {area === "send" && (
                          <Field
                            label="Silt receiving address"
                            id="silt-to"
                            value={form.to}
                            onChange={update("to")}
                            required
                          />
                        )}
                        {area === "stake" &&
                          ["delegate", "undelegate", "nominate"].includes(operation) && (
                            <>
                              <Select
                                label="Validator"
                                id="silt-validator"
                                value={validator}
                                choices={validators.map((v) => [
                                  v.account,
                                  encodeAddress("0x" + v.account, 42),
                                ])}
                                onChange={update("validator")}
                              />
                              {validators.find((v) => v.account === validator)?.commission !=
                                null && (
                                <p className="text-sm text-body-secondary">
                                  Commission{" "}
                                  {(
                                    (validators.find((v) => v.account === validator).commission *
                                      100) /
                                    65535
                                  ).toFixed(2)}
                                  % · Your earnings{" "}
                                  {formatUnits(
                                    validators.find((v) => v.account === validator).earnings || 0
                                  )}{" "}
                                  {symbol}
                                </p>
                              )}
                              {(validatorCursors.length > 1 || view.stake?.next) && (
                                <div className="flex gap-4">
                                  <Button
                                    small
                                    disabled={validatorCursors.length === 1}
                                    onClick={() =>
                                      setValidatorCursors(validatorCursors.slice(0, -1))
                                    }
                                  >
                                    Previous validators
                                  </Button>
                                  <Button
                                    small
                                    disabled={!view.stake?.next}
                                    onClick={() =>
                                      setValidatorCursors([...validatorCursors, view.stake.next])
                                    }
                                  >
                                    More validators
                                  </Button>
                                </div>
                              )}
                            </>
                          )}
                        {showPayee && (
                          <Select
                            id="silt-reward-destination"
                            label="Future SILT staking rewards"
                            value={destination}
                            choices={[["Free", "Keep in free balance"], ["Staked", "Automatically add to my stake"]]}
                            onChange={update("destination")}
                          />
                        )}
                        {kind !== "plan" && !["cancelOrder", "withdraw", "setPayee"].includes(operation) && (
                          <Field
                            label={"Amount in " + symbol}
                            id="silt-amount"
                            value={form.amount}
                            onChange={update("amount")}
                            required
                            placeholder={operation === "undelegate" ? "Amount or all" : "0.00"}
                          />
                        )}
                        {operation === "cancelOrder" && (
                          <OpenOrderPicker key={[view.snap.genesis,address,symbol].join("/")} book={view.book}
                            ticker={symbol} value={form.orderId} onChange={update("orderId")} />
                        )}
                        {["bid", "ask", "configure"].includes(operation) && (
                          <Field
                            id="silt-price"
                            label={
                              operation === "configure"
                                ? "Maximum SILT per token"
                                : "Limit price in SILT per token"
                            }
                            value={form.limit}
                            onChange={update("limit")}
                            required
                          />
                        )}
                        {operation === "configure" && (
                          <>
                            <Field
                              label="Percentage of future SILT staking rewards"
                              id="silt-percent"
                              value={form.percent}
                              onChange={update("percent")}
                              required
                            />
                            <Field
                              label="SILT cap per purchase"
                              id="silt-cap"
                              value={form.cap}
                              onChange={update("cap")}
                              required
                            />
                          </>
                        )}
                        {operation !== "nominate" && (
                          <details>
                            <summary className="text-sm text-body-secondary">
                              Network fee ·{" "}
                              {form.feeMode === "auto"
                                ? "Automatic"
                                : form.feeMode === "native"
                                  ? "SILT"
                                  : form.feeTicker || "Subnet token"}
                            </summary>
                            <Select
                              label="Fee source"
                              id="silt-fee-mode"
                              value={form.feeMode}
                              choices={[
                                ["auto", "Automatic"],
                                ["native", "SILT"],
                                ["token", "Subnet token"],
                                ...(operation === "undelegate"
                                  ? [["withdrawal", "From this withdrawal"]]
                                  : []),
                              ]}
                              onChange={update("feeMode")}
                            />
                            {(form.feeMode === "token" || form.feeMode === "auto") && (
                              <Field
                                id="silt-fee-token"
                                label="Fee token"
                                value={form.feeTicker}
                                onChange={(v) => update("feeTicker")(v.toUpperCase())}
                                placeholder={symbol === "SILT" ? view.asset : symbol}
                              />
                            )}
                          </details>
                        )}
                        <Button
                          id="silt-review"
                          primary
                          small
                          processing={busy}
                          disabled={!!view.pending || receiptTracking}
                          type="submit"
                        >
                          Review{" "}
                          {kind === "trade"
                            ? "order"
                            : kind === "transfer"
                              ? "transfer"
                              : kind === "plan"
                                ? "plan"
                                : "stake"}
                        </Button>
                      </form>
                    ) : (
                      !tickers.length && (
                        <p className="text-body-secondary">No subnet tokens are registered.</p>
                      )
                    )}
                  </>
                )
              )}
            </>
          )}
        </>
      )}
      {(error || readError) && (
        <p role="alert" id="silt-error" className="break-words text-alert-error">
          {error || readError}
        </p>
      )}
    </div>
  )
}

export function SiltPortfolio() {
  const { selected, available, classicalAddresses } = useSiltSelection()
  const [params, setParams] = useSearchParams()
  const [networkRevision, setNetworkRevision] = useState(0)
  useLayoutEffect(() => {
    const onNetworkChange = (changes, storageArea) => {
      if (storageArea !== "local" || !changes[networkKey]) return
      const { oldValue, newValue } = changes[networkKey]
      if (oldValue?.genesis !== newValue?.genesis || oldValue?.endpoint !== newValue?.endpoint)
        setNetworkRevision((revision) => revision + 1)
    }
    chrome.storage.onChanged.addListener(onNetworkChange)
    return () => chrome.storage.onChanged.removeListener(onNetworkChange)
  }, [])
  if (!selected) return null
  const requested = params.get("silt"),
    area = areas.includes(requested) ? requested : "overview"
  function go(value) {
    const next = new URLSearchParams(params)
    next.set("account", selected.address)
    next.set("silt", value)
    setParams(next)
  }
  function setAccount(address) {
    const next = new URLSearchParams(params)
    next.set("account", address)
    next.delete("folder")
    next.delete("silt")
    setParams(next)
  }
  return (
    <SiltAccountView
      key={selected.address + "/" + area + "/" + networkRevision}
      account={selected}
      available={available}
      classicalAddresses={classicalAddresses}
      area={area}
      go={go}
      setAccount={setAccount}
    />
  )
}
