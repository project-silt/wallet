import { getSiltNetwork } from "@core/domains/accounts/silt-network"
import { useSetting } from "@ui/state/settings"
import { isAccountPortfolio } from "@core/domains/keyring/exports"
import { encodeAddress } from "@polkadot/util-crypto"
import { ArrowDownLeftIcon, ArrowUpRightIcon, AwardIcon, BarChart2Icon, ClockIcon, EyeIcon, InfoIcon, LayersIcon, PlusIcon, PocketIcon, RepeatIcon, SettingsIcon, ShieldIcon } from "@talismn/icons"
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
  portfolioFreeBalances,
  publicNetwork,
  prepare,
  submit,
} from "./ledger"
import { orderPageView, turnOrderPage } from "./chain/network.js"
import { createSiltAccount, useSiltSelection } from "./selection"

import "./portfolio.css"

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
function usePrivateUnits() {
  const [hideBalances] = useSetting("hideBalances")
  return (value) => hideBalances ? "••••" : formatUnits(value)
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
function Help({ label, children }) {
  return (
    <Tooltip>
      <TooltipTrigger type="button" aria-label={`About ${label.toLowerCase()}`} className="silt-help">
        <InfoIcon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent><span className="block max-w-112">{children}</span></TooltipContent>
    </Tooltip>
  )
}

function Rows({ entries }) {
  return (
    <dl className="silt-rows">
      {entries.map(([label, value, explanation]) => (
        <div key={label}>
          <dt>{label}{explanation && <Help label={label}>{explanation}</Help>}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function PositionCard({ title, icon: Icon, children }) {
  return <section className="silt-position-card">
    <h2><Icon aria-hidden="true" />{title}</h2>
    {children}
  </section>
}

function BalancePositions({ view }) {
  const privateUnits = usePrivateUnits()
  const { wallet, snap } = view
  return <div className="silt-positions">
    <PositionCard title="Chain stake" icon={LayersIcon}>
      <Rows entries={[
        ["Bonded", privateUnits(wallet.bonded) + " SILT", "Your own SILT staked to run a chain validator."],
        ["Nominated", privateUnits(wallet.nominated) + " SILT", "Your SILT backing the chain validators you selected."],
        ...(wallet.unlocking > 0n ? [["Unbonding", privateUnits(wallet.unlocking) + " SILT",
          "SILT in an existing unstaking queue. Open Staking to see how much you can collect."]] : []),
      ]} />
    </PositionCard>
    {(!snap.pos || wallet.immature > 0n) && <PositionCard title="Mining" icon={ClockIcon}>
      <Rows entries={[
        ["Pending mining rewards", privateUnits(wallet.immature) + " SILT",
          "Mining rewards earned by this address that have yet to reach their unlock block."],
        ...(wallet.nextMiningReward ? [["Next unlock", `${privateUnits(wallet.nextMiningReward.amount)} SILT at block ${wallet.nextMiningReward.height.toLocaleString()}`,
          "This reward moves to free balance automatically at the indicated block."]] : []),
      ]} />
    </PositionCard>}
  </div>
}

function ValidatorPositions({ stake, asset, onPrevious, onNext }) {
  const privateUnits = usePrivateUnits()
  const native = asset === "SILT"
  const positions = stake.validators.filter((v) => BigInt(v.allocation) > 0n || (!native && BigInt(v.earnings) > 0n))
  return <PositionCard title={native ? "Validator allocations" : "Subnet positions"} icon={LayersIcon}>
    {positions.length ? <ul className="silt-validator-positions">
      {positions.map((v) => {
        const address = encodeAddress("0x" + v.account, 42)
        return <li key={v.account}>
          <details>
            <summary><span>{address.slice(0, 8)}…{address.slice(-8)}</span><strong>{privateUnits(v.allocation)} {asset}</strong></summary>
            <div className="silt-position-address">{address}</div>
            {!native && <Rows entries={[["Staking earnings", privateUnits(v.earnings) + " " + asset]]} />}
          </details>
        </li>
      })}
    </ul> : <p className="silt-muted">{onPrevious || onNext ? "No positions on this validator page." :
      native ? "This account has no backing in the current election." : "This account has no stake or earnings with these subnet validators."}</p>}
    {(onPrevious || onNext) && <div className="silt-pager">
      <button type="button" disabled={!onPrevious} onClick={onPrevious}>Previous validators</button>
      <button type="button" disabled={!onNext} onClick={onNext}>More validators</button>
    </div>}
  </PositionCard>
}

export function SiltNetworkSettings({ onConnected = () => {} }) {
  const [saved, setSaved] = useState(null)
  const [endpoint, setEndpoint] = useState("")
  const [pin, setPin] = useState("")
  const [advanced, setAdvanced] = useState(!publicNetwork)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const localPresets = networkPresets.filter(item => item.endpoint !== publicNetwork?.endpoint)
  const activePreset = networkPresets.find(item => item.endpoint === saved?.endpoint)
  const preset = localPresets.find(item => item.endpoint === endpoint)

  useEffect(() => {
    let current = true
    getSiltNetwork().then(config => {
      if (!current) return
      setSaved(config)
      if (config && config.endpoint !== publicNetwork?.endpoint) {
        setEndpoint(config.endpoint)
        setPin(config.genesis)
        setAdvanced(true)
      }
    }).catch(error => { if (current) setError(human(error)) })
    return () => { current = false }
  }, [])

  const chooseEndpoint = (value) => {
    setError("")
    setEndpoint(value)
    setPin(value === saved?.endpoint ? saved.genesis : "")
  }

  async function activate(url, genesis) {
    setBusy(true)
    setError("")
    try {
      await connect(url, genesis)
      setSaved(await getSiltNetwork())
      onConnected()
    } catch (error) {
      setError(human(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="silt-network-title" className="flex max-w-180 flex-col gap-6">
      <h2 id="silt-network-title" className="font-bold text-lg">Silt Network</h2>
      <p role="status">Selected network: {activePreset?.name || (saved ? "Custom Silt node" : "None")}</p>
      {advanced && saved && !activePreset && <p className="break-all text-sm">{saved.endpoint}</p>}
      {publicNetwork && (
        <Button small type="button" id="silt-use-mainnet" processing={busy}
          onClick={() => activate(publicNetwork.endpoint, publicNetwork.genesis)}>
          {activePreset?.endpoint === publicNetwork.endpoint ? `Retry ${publicNetwork.name}` : `Use ${publicNetwork.name}`}
        </Button>
      )}
      <details open={advanced} onToggle={event => setAdvanced(event.currentTarget.open)}>
        <summary className="cursor-pointer py-2">Advanced</summary>
        <form className="mt-4 flex flex-col gap-5" onSubmit={event => {
          event.preventDefault()
          if (!busy) void activate(endpoint, pin)
        }}>
          <Select label="Silt development network" id="silt-network-preset"
            value={preset?.endpoint || "custom"}
            choices={[["custom", "Custom local node"], ...localPresets.map(item => [item.endpoint, item.name])]}
            onChange={value => chooseEndpoint(value === "custom" ? "" : value)} />
          <Field id="silt-endpoint" label="Local RPC endpoint" value={endpoint}
            onChange={chooseEndpoint} placeholder="http://127.0.0.1:9944/" required />
          <Field id="silt-genesis" label="Genesis hash" value={pin} onChange={setPin}
            placeholder="Optional for a new local endpoint" />
          <Button primary small type="submit" id="silt-connect" processing={busy}>Connect local node</Button>
        </form>
      </details>
      <p className="text-sm text-body-secondary">The selected Silt node receives the public addresses you look up.</p>
      {error && <p role="alert" className="text-alert-error">{error}</p>}
    </section>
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
  const privateUnits = usePrivateUnits()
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
            String(o.id), "#" + o.id + " · " + o.side + " " + privateUnits(o.quantity) +
              " " + ticker + " @ " + privateUnits(o.price) + " SILT",
          ]),
        ]} onChange={onChange}
      />
    }}</OrderPage>}
  </>
}

function SiltAccountView({ account, available, hasMultipleAccounts, classicalAddresses, area, go, setAccount }) {
  const privateUnits = usePrivateUnits()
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
  const [networkName, setNetworkName] = useState(publicNetwork?.name || "Silt")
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
    void getSiltNetwork().then(config => {
      if (current && config) {
        setNetworkName(networkPresets.find(item => item.endpoint === config.endpoint)?.name || "Custom Silt node")
      }
    }).catch(() => {})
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
    <div id="silt-portfolio" className={`flex w-full min-w-0 flex-col gap-8${IS_POPUP ? " silt-popup" : ""}`}>
      <PortfolioHeaderCard address={address} className="silt-wallet-card">
        <div className="silt-identity">
          <AccountIcon address={address} className="silt-identicon" />
          <div className="silt-account-picker">
            <select aria-label="Silt account" title={account.name || "Silt account"} value={address}
              onChange={(event) => setAccount(event.target.value)}>
              {hasMultipleAccounts && <option value="">All Accounts</option>}
              {available.map((a) => <option key={a.address} value={a.address}>{a.name || "Silt account"}</option>)}
            </select>
            <span className="silt-address-short" title={address}>{address.slice(0, 8)}…{address.slice(-8)}</span>
          </div>
          <button className="silt-icon-action" type="button" aria-label="Create or import account" title="Create or import account" onClick={createSiltAccount}><PlusIcon /></button>
          <button className="silt-icon-action" id="silt-network" type="button" aria-label="Silt network settings" title="Silt network settings" onClick={() => setArea("network")}><SettingsIcon /></button>
        </div>
        <div className="silt-hero-main">
          <dl className="silt-free-balance">
            <div><dt>Free balance <Help label="Free balance">SILT available to transfer, trade, stake, or pay fees.</Help></dt>
              <dd><strong id="silt-balance">{view ? privateUnits(view.wallet.free) : "—"}</strong> <span>SILT</span></dd>
            </div>
          </dl>
          <div className="silt-access" id={watchOnly ? "silt-watch-only" : undefined}>
            {watchOnly ? <EyeIcon aria-hidden="true" /> : <ShieldIcon aria-hidden="true" />}
            {historical ? "Historical · read only" : watchOnly ? "Watch only" : "Signing account"}
          </div>
        </div>
        <div className="silt-hero-actions">
          <PortfolioAction id="silt-receive" analyticsPage={analyticsPage} analyticsName="Goto" label={historical ? "Address" : "Receive"}
            icon={ArrowDownLeftIcon} disabled={busy} onClick={() => setArea("receive")} />
          <PortfolioAction id="silt-send" analyticsPage={analyticsPage} analyticsName="Goto" label="Send" icon={ArrowUpRightIcon}
            disabled={watchOnly || busy} disabledReason={watchOnly ? "This account is watch only" : undefined} onClick={() => setArea("send")} />
        </div>
      </PortfolioHeaderCard>

      <nav className="silt-page-nav" aria-label="Silt portfolio pages">
        {[
          ["overview", "Assets", PocketIcon],
          ["markets", "Markets", BarChart2Icon],
          ["stake", "Staking", LayersIcon],
          ["plans", "Plans", RepeatIcon],
          ["rewards", "Rewards", AwardIcon],
        ].map(([id, label, Icon]) => (
          <button type="button" id={"silt-" + id} key={id} aria-current={area === id ? "page" : undefined}
            onClick={() => setArea(id)}>
            <Icon aria-hidden="true" />{label}
          </button>
        ))}
      </nav>

      {area === "network" ? (
        <SiltNetworkSettings onConnected={() => setArea("overview")} />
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
        </section>
      ) : (
        <>
          {!view && (
            <div className="flex flex-col gap-4">
              <p className="text-body-secondary">
                {reading
                  ? `Reading ${networkName}…`
                  : readError ? `Could not load balances from ${networkName}.`
                    : "Choose a Silt network to view your balance."}
              </p>
              {!reading && (
                <div className="flex flex-wrap gap-4">
                  {readError && <Button small onClick={() => { setReading(true); reloadView() }}>Retry</Button>}
                  <Button small onClick={() => setArea("network")}>Silt Network</Button>
                </div>
              )}
            </div>
          )}
          {view && (
            <>
              <div className="silt-snapshot" data-provisional={view.snap.provisional}>
                <span><span className="silt-status-dot" aria-hidden="true" />{view.endpoint === publicNetwork?.endpoint ? publicNetwork.name : view.snap.name}</span>
                <span>{view.snap.provisional ? "Mined" : "Finalized"} · Block {view.snap.height.toLocaleString()}</span>
              </div>
              {area === "overview" && (
                <>
                  <BalancePositions view={view} />
                  {displayedTokens.length > 0 && (
                    <PositionCard title="Subnet tokens" icon={PocketIcon}>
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
                              privateUnits(view.book.balance) + " " + view.asset,
                              "Tokens available to transfer, trade, or stake in this subnet.",
                            ],
                          ]}
                        />
                      )}
                    </PositionCard>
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
                      " · Fee " + privateUnits(view.receipt.fee) + " SILT"}
                    {view.receipt.feeTicker &&
                      " · Sold " +
                        privateUnits(view.receipt.assetSold) +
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
                          ["Miner emissions", privateUnits(view.rewards.amount) + " " + symbol],
                          ["Task bounties", privateUnits(view.rewards.bounties) + " " + symbol],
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
                          ["Reserved", privateUnits(view.plan.pending) + " SILT"],
                        ]}
                      />
                    )}
                    {area === "stake" && view.stake && <>
                      {symbol === "SILT" && <PositionCard title="SILT staking" icon={LayersIcon}>
                        <Rows entries={[
                          ["Active backing", privateUnits(view.stake.active) + " SILT", "This account’s share of stake assigned to validators in the current election."],
                          ["Staking rewards", view.stake.rewardDestination === "Staked" ? "Automatically restake" : "Free balance",
                            "Future SILT staking rewards follow this account’s payout destination."],
                          ...(!view.stake.instantExit || BigInt(view.stake.withdrawable) > 0n
                            ? [["Available to collect", privateUnits(view.stake.withdrawable) + " SILT"]] : []),
                        ]} />
                      </PositionCard>}
                      <ValidatorPositions stake={view.stake} asset={symbol}
                        onPrevious={validatorCursors.length > 1 ? () => setValidatorCursors(validatorCursors.slice(0, -1)) : undefined}
                        onNext={view.stake.next ? () => setValidatorCursors([...validatorCursors, view.stake.next]) : undefined} />
                      {watchOnly && <p className="silt-read-only"><EyeIcon aria-hidden="true" />This address is watch only. Its owner manages stake from a signing wallet.</p>}
                    </>}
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
                                  {privateUnits(
                                    validators.find((v) => v.account === validator).earnings || 0
                                  )}{" "}
                                  {symbol}
                                </p>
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

function AllAccounts({ all, classicalAddresses, area, go, setAccount, folderName }) {
  const privateUnits = usePrivateUnits()
  const [revision, refresh] = useState(0)
  const [snapshot, setSnapshot] = useState(null)
  const [status, setStatus] = useState("")
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (area !== "overview") return
    let current = true
    const addresses = all.map(a => a.address)
    setSnapshot(null)
    setLoading(true)
    setStatus("Reading balances…")
    portfolioFreeBalances(addresses, () => current).then(result => {
      if (!current) return
      setSnapshot(result)
      setStatus(result ? "" : "Connect a Silt network to view balances.")
    }).catch(error => {
      if (current) setStatus(human(error))
    }).finally(() => {
      if (current) setLoading(false)
    })
    return () => { current = false }
  }, [all, area, revision])
  const included = all.filter(isAccountPortfolio)
  const total = snapshot && included.every(a => typeof snapshot.balances.get(a.address) === "bigint")
    ? included.reduce((sum, a) => sum + snapshot.balances.get(a.address), 0n) : null
  return (
    <section id="silt-portfolio" aria-labelledby="silt-all-title" className="flex w-full min-w-0 flex-col">
      <div className="silt-identity">
        <h1 id="silt-all-title" className="grow font-bold text-xl">{folderName || "All Accounts"}</h1>
        <button className="silt-icon-action" type="button" aria-label="Create or import account" onClick={createSiltAccount}><PlusIcon /></button>
        <button className="silt-icon-action" type="button" aria-label="Silt network settings" onClick={() => go("network")}><SettingsIcon /></button>
      </div>
      {area === "network" && <SiltNetworkSettings onConnected={() => go("overview")} />}
      {area === "activity" && <p>Choose an account to view its latest transaction.</p>}
      {area === "markets" && <p>Choose an account to view its markets.</p>}
      {area === "overview" && <div className="silt-position-card">
        <h2>SILT portfolio free balance</h2>
        <strong>{total === null ? "—" : privateUnits(total) + " SILT"}</strong>
        <div className="silt-muted" role="status">{snapshot
          ? (snapshot.endpoint === publicNetwork?.endpoint ? publicNetwork.name : snapshot.snap.name) + " · " + (snapshot.snap.provisional ? "Mined" : "Finalized") + " · Block " + snapshot.snap.height.toLocaleString()
          : status}</div>
        {snapshot && total === null && <p className="silt-muted">Some balances are unavailable.</p>}
        <button type="button" className="underline" disabled={loading} onClick={() => refresh(n => n + 1)}>{snapshot ? "Refresh balances" : "Retry"}</button>
      </div>}
      {all.length === 0 && <p>No Silt accounts in this folder.</p>}
      <ul className="silt-account-list">
        {all.map((a) => (
          <li key={a.address}>
            <button type="button" onClick={() => setAccount(a.address)}>
              <AccountIcon address={a.address} className="silt-identicon" />
              <span className="min-w-0">
                <strong className="block truncate">{a.name || "Account"}</strong>
                <span className="silt-address-short" title={a.address}>{a.address.slice(0, 8)}…{a.address.slice(-8)}</span>
              </span>
              <span className="silt-account-access">{
                classicalAddresses.has(a.address) ? "Historical · read only"
                  : a.type === "watch-only" ? "Watch only" : "Signing account"
              }
                {area === "overview" && <span className="block">{
                  typeof snapshot?.balances.get(a.address) === "bigint"
                    ? privateUnits(snapshot.balances.get(a.address)) + " SILT"
                    : snapshot ? "Unavailable" : "—"
                }</span>}
                {!isAccountPortfolio(a) && <span className="block">Excluded from total</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function SiltPortfolio() {
  const { all, selected, available, showAll, folderName, classicalAddresses } = useSiltSelection()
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
  const requested = params.get("silt"),
    area = areas.includes(requested) ? requested : "overview"
  function go(value) {
    const next = new URLSearchParams(params)
    if (selected) next.set("account", selected.address)
    next.set("silt", value)
    setParams(next)
  }
  function setAccount(address) {
    const next = new URLSearchParams(params)
    if (address) next.set("account", address)
    else next.delete("account")
    next.delete("folder")
    if (!showAll || !["activity", "markets"].includes(area)) next.delete("silt")
    setParams(next)
  }
  if (showAll) return <AllAccounts key={networkRevision} all={all} classicalAddresses={classicalAddresses}
    area={area} go={go} setAccount={setAccount} folderName={folderName} />
  if (!selected) return (
    <section id="silt-portfolio" className="flex flex-col gap-4">
      {area === "network" ? <SiltNetworkSettings onConnected={() => go("overview")} /> : <>
        <h1 className="font-bold text-xl">Add a Silt account</h1>
        <Button primary onClick={createSiltAccount}>Add Account</Button>
      </>}
    </section>
  )
  return (
    <SiltAccountView
      key={selected.address + "/" + area + "/" + networkRevision}
      account={selected}
      hasMultipleAccounts={all.length > 1}
      available={available}
      classicalAddresses={classicalAddresses}
      area={area}
      go={go}
      setAccount={setAccount}
    />
  )
}
