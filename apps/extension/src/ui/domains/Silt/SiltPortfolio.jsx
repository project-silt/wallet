import { getSiltNetwork } from "@core/domains/accounts/silt-network"
import { useSetting } from "@ui/state/settings"
import { isAccountPortfolio } from "@core/domains/keyring/exports"
import { privatePreset, privateProfile } from "./chain/private-profile.js"
import { encodeAddress } from "@polkadot/util-crypto"
import { ArrowDownLeftIcon, ArrowUpRightIcon, AwardIcon, BarChart2Icon, ChevronDownIcon, ClockIcon, EyeIcon, InfoIcon, LayersIcon, PlusIcon, PocketIcon, RepeatIcon, SettingsIcon, ShieldIcon } from "@talismn/icons"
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
import { useLocation, useSearchParams } from "react-router-dom"
import {
  connect,
  forgetPending,
  formatUnits,
  ledgerView,
  networkKey,
  networkPresets,
  portfolioFreeBalances,
  publicNetwork,
  publicOnly,
  prepare,
  submit,
} from "./ledger"
import { parseTradeTicket } from "./trade-ticket.js"
import { orderPageView, turnOrderPage } from "./chain/network.js"
import { createSiltAccount, useSiltSelection } from "./selection"

import { AccountHistory } from "./AccountHistory"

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
  markets: { buy: "Buy now", sell: "Sell now", bid: "Place bid", ask: "Place ask", cancelOrder: "Cancel order" },
  plans: { configure: "Set purchase plan", cancel: "Cancel purchase plan" },
  native: {
    join: "Join SCP attendance · permanent 10 SILT bond",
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

function BalanceNumber({ value }) {
  const decimal = value.indexOf(".")
  if (decimal < 0) return value
  return <>{value.slice(0, decimal)}<wbr /><span className="silt-fraction">{value.slice(decimal)}</span></>
}

function AddressPreview({ address }) {
  return <span className="silt-address-short" title={address}>{address.slice(0, 6)}<span className="silt-address-extra">{address.slice(6, 8)}</span>…<span className="silt-address-extra">{address.slice(-8, -6)}</span>{address.slice(-6)}</span>
}

const human = (error) => (error instanceof Error ? error.message : String(error))
const accountName = (account) => account.name || "Silt account"
const accountWithAddress = (account) => accountName(account) + " · " + account.address.slice(0, 8) + "…" + account.address.slice(-8)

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
  const [imported, setImported] = useState(null)
  const [savedCert, setSavedCert] = useState("")
  const [replaceCertificate, setReplaceCertificate] = useState(false)
  const [saved, setSaved] = useState(null)
  const [endpoint, setEndpoint] = useState("")
  const [pin, setPin] = useState("")
  const [advancedChoice, setAdvancedChoice] = useState(null)
  const advanced = advancedChoice ?? (!publicNetwork || Boolean(saved && saved.endpoint !== publicNetwork.endpoint))
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const localPresets = networkPresets.filter(item => item.endpoint !== publicNetwork?.endpoint)
  const isPrivate = !publicOnly && endpoint === privatePreset
  const changingCert = isPrivate && imported && savedCert && savedCert !== imported.cert
  const activePreset = networkPresets.find(item => item.endpoint === saved?.endpoint)
  const preset = localPresets.find(item => item.endpoint === endpoint)

  useEffect(() => {
    let current = true
    getSiltNetwork().then(config => {
      if (!current) return
      setSaved(config)
      if (config && config.endpoint !== publicNetwork?.endpoint) {
        setEndpoint(config.privateProfile ? privatePreset : config.endpoint)
        setImported(config.privateProfile || null)
        setSavedCert(config.privateProfile?.cert || "")
        setPin(config.genesis)
      }
    }).catch(error => { if (current) setError(human(error)) })
    return () => { current = false }
  }, [])

  const chooseEndpoint = (value) => {
    setError("")
    setReplaceCertificate(false)
    setEndpoint(value)
    setPin(value === saved?.endpoint ? saved.genesis : "")
  }

  async function activate(url, genesis) {
    setBusy(true)
    setError("")
    try {
      if (url === privatePreset) {
        if (!imported) throw new Error("Choose browser-wallet.json from your private Silt launcher.")
        await connect(imported.endpoint, imported.genesis, imported, replaceCertificate)
      } else await connect(url, genesis)
      setSaved(await getSiltNetwork())
      onConnected()
    } catch (error) {
      setError(human(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section id="silt-network-panel" aria-labelledby="silt-network-title" className="flex max-w-180 flex-col gap-6">
      <h2 id="silt-network-title" className="font-bold text-lg">Silt Network</h2>
      <p role="status">Selected network: {activePreset?.name || (saved ? "Custom Silt node" : "None")}</p>
      {advanced && saved && !activePreset && <p className="break-all text-sm">{saved.endpoint}</p>}
      {publicNetwork && (
        <Button small type="button" id="silt-use-mainnet" processing={busy}
          onClick={() => activate(publicNetwork.endpoint, publicNetwork.genesis)}>
          {activePreset?.endpoint === publicNetwork.endpoint ? `Retry ${publicNetwork.name}` : `Use ${publicNetwork.name}`}
        </Button>
      )}
      {!publicOnly && <div>
        <button type="button" className="flex items-center gap-2 py-2" aria-expanded={advanced}
          aria-controls="silt-network-advanced" onClick={() => setAdvancedChoice(!advanced)}>
          <ChevronDownIcon className={advanced ? "rotate-180" : ""} aria-hidden="true" />Advanced
        </button>
        <div id="silt-network-advanced" hidden={!advanced}>
          <form className="mt-4 flex flex-col gap-5" onSubmit={event => {
            event.preventDefault()
            if (!busy) void activate(endpoint, pin)
          }}>
            <Select label="Silt development network" id="silt-network-preset"
              value={preset?.endpoint || "custom"}
              choices={[["custom", "Custom local node"], ...localPresets.map(item => [item.endpoint, item.name])]}
              onChange={value => chooseEndpoint(value === "custom" ? "" : value)} />
      {isPrivate && (
        <label className="flex flex-col gap-2">
          Private launcher profile
          <input id="silt-private-profile" type="file" accept=".json,application/json" onChange={async event => {
            const file = event.target.files?.[0]
            setImported(null)
            setReplaceCertificate(false)
            setError("")
            if (!file) return
            try {
              if (file.size > 1048576) throw new Error("Private wallet profile exceeds 1 MiB.")
              const profile = privateProfile(JSON.parse(await file.text()))
              const storageKey = "silt:private-profile:" + profile.endpoint
              const saved = (await chrome.storage.local.get(storageKey))[storageKey]
              setSavedCert(saved?.cert || "")
              setImported(profile)
            } catch (cause) {
              setError(human(cause))
            }
          }} />
          <span className="text-sm">Choose browser-wallet.json from your private launcher directory.</span>
        </label>
      )}
      {changingCert && (
        <label><input type="checkbox" id="silt-replace-pin" checked={replaceCertificate}
          onChange={event => setReplaceCertificate(event.target.checked)} /> Replace the saved RPC certificate with the one in this profile</label>
      )}
            <Field id="silt-endpoint" label="Local RPC endpoint" value={isPrivate ? imported?.endpoint || "" : endpoint} readOnly={isPrivate}
              onChange={chooseEndpoint} placeholder="http://127.0.0.1:9944/" required />
            <Field id="silt-genesis" label="Genesis hash" value={isPrivate ? imported?.genesis || "" : pin} readOnly={isPrivate} onChange={setPin}
              placeholder="Optional for a new local endpoint" />
            <Button primary small type="submit" id="silt-connect" processing={busy}>Connect local node</Button>
          </form>
        </div>
      </div>}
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
    <div className="silt-market-depth">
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

function NetworkSettingsButton({ open, onClick, disabled }) {
  return <button className="silt-icon-action" id="silt-network" type="button"
    aria-label="Silt network settings" title={open ? "Close Silt network settings" : "Silt network settings"}
    aria-expanded={open} aria-controls={open ? "silt-network-panel" : undefined}
    disabled={disabled} onClick={onClick}><SettingsIcon aria-hidden="true" /></button>
}

function SiltAccountView({ account, available, hasMultipleAccounts, classicalAddresses, area, go, setAccount, settingsOpen, toggleSettings }) {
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
  const signingOpen = Boolean(view?.snap.pos && !view.snap.provisional)
  const watchOnly = account.type === "watch-only" || historical
  const address = account.address,
    kind = { send: "transfer", markets: "trade", stake: "stake", plans: "plan" }[area]
  const savedRecipients = available.filter(a => a.address !== address && !classicalAddresses.has(a.address))
  const names = new Map()
  for (const a of available) names.set(accountName(a), (names.get(accountName(a)) || 0) + 1)
  const symbol = ticker || (area === "send" || area === "stake" ? "SILT" : view?.asset || "")
  const modes = area === "stake" ? options[symbol === "SILT" ? "native" : "alpha"] : options[area]
  const availableModes = Object.entries(modes || {}).filter(([action]) =>
    (action !== "join" || view?.snap?.version >= 41 && view?.stake?.scp?.active && view.stake.scp.bondedAt === null) &&
    (!view?.snap?.scp?.active || action !== "configure" || view.snap.version >= 41) &&
    (!view?.stake?.scp?.active || action === "join" || view.stake.scp.migrated && (
      action === "unbond" && BigInt(view.stake.nominated) > 0n ||
      action === "unbondSelf" && BigInt(view.stake.bonded) > 0n ||
      action === "withdraw" && BigInt(view.stake.withdrawable) > 0n)) &&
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
      if (form.ticket && (form.ticket.genesis !== view.snap.genesis || form.ticket.symbol !== symbol))
        throw new Error("The network or market changed. Import the order again.")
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
        if (kind === "transfer") setForm(empty)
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
      <PortfolioHeaderCard colorSeed={address} className="silt-wallet-card">
        <div className="silt-identity">
          <AccountIcon address={address} className="silt-identicon" />
          <div className="silt-account-picker">
            <select aria-label="Silt account" title={account.name || "Silt account"} value={address}
              onChange={(event) => setAccount(event.target.value)}>
              {hasMultipleAccounts && <option value="">All Accounts</option>}
              {available.map((a) => <option key={a.address} value={a.address}>{names.get(accountName(a)) > 1 ? accountWithAddress(a) : accountName(a)}</option>)}
            </select>
            <AddressPreview address={address} />
          </div>
          <button className="silt-icon-action" type="button" aria-label="Create or import account" title="Create or import account" onClick={createSiltAccount}><PlusIcon /></button>
          <NetworkSettingsButton open={settingsOpen} onClick={toggleSettings} disabled={busy} />
        </div>
        <div className="silt-hero-main">
          <dl className="silt-free-balance">
            <div><dt>Free balance <Help label="Free balance">SILT available to transfer, trade, stake, or pay fees.</Help></dt>
              <dd><strong id="silt-balance"><BalanceNumber value={view ? privateUnits(view.wallet.free) : "—"} /></strong> <span>SILT</span></dd>
            </div>
          </dl>
          <div className="silt-access" id={watchOnly ? "silt-watch-only" : undefined}>
            {watchOnly ? <EyeIcon aria-hidden="true" /> : <ShieldIcon aria-hidden="true" />}
            {historical ? "Historical · read only" : watchOnly ? "Watch only" : "Account"}
          </div>
        </div>
        <div className="silt-hero-actions">
          <PortfolioAction id="silt-receive" analyticsPage={analyticsPage} analyticsName="Goto" label={historical ? "Address" : "Receive"}
            icon={ArrowDownLeftIcon} disabled={busy} onClick={() => setArea("receive")} />
          <PortfolioAction id="silt-send" analyticsPage={analyticsPage} analyticsName="Goto" label="Send" icon={ArrowUpRightIcon}
            disabled={watchOnly || busy || !signingOpen} disabledReason={watchOnly ? "This account is watch only" :
              !view ? "Connect to a Silt network to check signing availability" :
              !signingOpen ? "Sending opens after the first finalized staking block" : undefined} onClick={() => setArea("send")} />
        </div>
      </PortfolioHeaderCard>

      {view && !signingOpen && !settingsOpen && (
        <p className="text-sm text-body-secondary">
          Receive SILT and track mining rewards here. Wallet signing opens after the first finalized staking block.
          During mining, use siltcli to send spendable SILT, self-bond, or nominate a validator.
        </p>
      )}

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

      {settingsOpen ? (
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
          {area === "activity" && <AccountHistory address={address} receipt={view?.receipt} units={privateUnits} />}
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
                  <Button small onClick={toggleSettings}>Silt Network</Button>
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
              {view.snap.verifiedScp && <p id="silt-scp-finality">Quorum verified through block {view.snap.finalHeight.toLocaleString()}.</p>}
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
                area !== "activity" && view.receipt && (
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
                    {area === "markets" && view.book && !watchOnly && (
                      <label className="text-body-secondary">
                        Import Siltapp order
                        <input type="file" accept=".json,application/json" className="block w-full text-sm"
                          onChange={async event => {
                            const file = event.target.files?.[0]
                            event.target.value = ""
                            if (!file) return
                            try {
                              if (file.size > 2048) throw new Error("Choose a Siltapp order ticket under 2 KB.")
                              const ticket = parseTradeTicket(await file.text(), view.snap.genesis, symbol)
                              setOp(ticket.operation)
                              setForm({...empty, amount:ticket.quantity, limit:ticket.limit, ticket:{genesis:ticket.genesis, symbol:ticket.ticker}})
                              setError("")
                            } catch (err) { setError(err.message) }
                          }} />
                      </label>
                    )}
                    {area === "markets" && <MarketDepth book={view.book} ticker={symbol} />}
                    {area === "markets" && view.book?.pages && operation === "buy" && (
                      <p className="text-sm text-body-secondary">
                        One buy checks up to 1,024 asks, skips yours, and can fill up to 256 other orders.
                        Review the full cost before signing.
                      </p>
                    )}
                    {["markets", "plans"].includes(area) && !displayedTokens.length && (
                      <p className="text-sm text-body-secondary">
                        {signingOpen ? "A registered subnet is required." : "Subnet registration opens after the first finalized staking block."}
                        {" "}Trading also requires funded orders.{" "}
                        <a className="underline" href="https://localnet.siltapp.io/#trade" target="_blank" rel="noopener noreferrer">
                          View the localnet trading replay with test tokens
                        </a>. To practice, connect your own staking localnet under Silt Network → Advanced.
                      </p>
                    )}
                    {area === "stake" && view.snap.version < 34 && (
                      <p className="text-sm text-body-secondary">
                        Runtime v{view.snap.version} pays SILT staking rewards to your free balance.
                        Automatic restaking requires runtime v34 or later.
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
                          ...(view.snap.scp?.active ? [["Funding", view.snap.scp.attendancePlan ? "Future SCP attendance earnings" : "Existing escrow only"]] : []),
                          ["Current plan", view.plan.bps / 100 + "% into " + view.plan.ticker],
                          ["Reserved", privateUnits(view.plan.pending) + " SILT"],
                        ]}
                      />
                    )}
                    {area === "stake" && view.stake?.scp?.active && view.snap.version >= 41 && (
                      <Rows entries={[["SCP attendance", view.stake.scp.bondedAt === null ? "Not enrolled" : "Bonded at block " + view.stake.scp.bondedAt]]} />
                    )}
                    {area === "stake" && view.stake && !view.stake.scp?.active && <>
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
                      {watchOnly && <p className="silt-read-only"><EyeIcon aria-hidden="true" />Watch only. To change stake, open the wallet that controls this address.</p>}
                    </>}
                    {kind &&
                    !watchOnly &&
                    signingOpen &&
                    (tickers.length || (area === "plans" && view.plan)) ? (
                      <form className="silt-transaction-form flex flex-col" onSubmit={reviewAction}>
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
                        {area === "send" && <>
                          {savedRecipients.length > 0 && <Select
                            label="Send to a saved account"
                            id="silt-saved-recipient"
                            value={savedRecipients.some(a => a.address === form.to) ? form.to : ""}
                            choices={[["", "Enter an address"], ...savedRecipients.map(a => [a.address, accountWithAddress(a)])]}
                            onChange={update("to")}
                          />}
                          <Field
                            label="Silt receiving address"
                            id="silt-to"
                            value={form.to}
                            onChange={update("to")}
                            required
                          />
                        </>}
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
                        {kind === "trade" && operation === "ask" &&
                          view.asset === symbol && view.book?.balance != null && (
                            <Rows entries={[["Available to sell", privateUnits(view.book.balance) + " " + symbol,
                              "Your free token balance before any trading fee."]]} />
                          )}
                        {kind !== "plan" && !["cancelOrder", "withdraw", "setPayee", "join"].includes(operation) && (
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
                        {["buy", "sell", "bid", "ask", "configure"].includes(operation) && (
                          <Field
                            id="silt-price"
                            label={
                              operation === "buy" ? "Maximum SILT per token (optional)"
                                : operation === "sell" ? "Minimum SILT per token (optional)"
                                : operation === "configure"
                                ? "Maximum SILT per token"
                                : "Limit price in SILT per token"
                            }
                            value={form.limit}
                            onChange={update("limit")}
                            required={!["buy","sell"].includes(operation)}
                          />
                        )}
                        {operation === "configure" && (
                          <>
                            <Field
                              label={view.snap.scp?.active ? "Percentage of future SCP attendance earnings" : "Percentage of future SILT staking rewards"}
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
                        {!["nominate","join"].includes(operation) && (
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
                      !tickers.length && !["markets", "plans", "rewards"].includes(area) && (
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

function AllAccounts({ all, classicalAddresses, area, go, setAccount, folderName, settingsOpen, toggleSettings }) {
  const privateUnits = usePrivateUnits()
  const refresh = useRef(null)
  const [snapshot, setSnapshot] = useState(null)
  const [status, setStatus] = useState("Reading balances…")
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    if (area !== "overview" || settingsOpen) return
    let current = true
    let inFlight = false
    const addresses = all.map(a => a.address)
    setSnapshot(null)
    setLoading(true)
    setStatus("Reading balances…")
    async function read() {
      if (inFlight) return
      inFlight = true
      setLoading(true)
      try {
        const result = await portfolioFreeBalances(addresses, () => current)
        if (current) {
          setSnapshot(result)
          setStatus(result ? "" : "Connect a Silt network to view balances.")
        }
      } catch (error) {
        if (current) {
          setSnapshot(null)
          setStatus(human(error))
        }
      } finally {
        inFlight = false
        if (current) setLoading(false)
      }
    }
    const readVisible = () => { if (!document.hidden) void read() }
    refresh.current = read
    void read()
    const timer = setInterval(readVisible, 15000)
    document.addEventListener("visibilitychange", readVisible)
    return () => {
      current = false
      refresh.current = null
      clearInterval(timer)
      document.removeEventListener("visibilitychange", readVisible)
    }
  }, [all, area, settingsOpen])
  const included = all.filter(isAccountPortfolio)
  const total = snapshot && included.every(a => typeof snapshot.balances.get(a.address) === "bigint")
    ? included.reduce((sum, a) => sum + snapshot.balances.get(a.address), 0n) : null
  return (
    <section id="silt-portfolio" aria-labelledby="silt-all-title" className={`flex w-full min-w-0 flex-col${IS_POPUP ? " silt-popup" : ""}`}>
      <PortfolioHeaderCard colorSeed="silt-portfolio" className="silt-wallet-card">
        <div className="silt-identity">
          <h1 id="silt-all-title" className="grow truncate font-bold text-xl">{folderName || "All Accounts"}</h1>
          <button className="silt-icon-action" type="button" aria-label="Create or import account" onClick={createSiltAccount}><PlusIcon /></button>
          <NetworkSettingsButton open={settingsOpen} onClick={toggleSettings} />
        </div>
        {area === "overview" && !settingsOpen && <div className="silt-all-balance">
          <h2>SILT portfolio free balance</h2>
          <div className="silt-free-balance"><strong><BalanceNumber value={total === null ? "—" : privateUnits(total)} /></strong> SILT</div>
          <div className="silt-muted" role="status">{snapshot
            ? (snapshot.endpoint === publicNetwork?.endpoint ? publicNetwork.name : snapshot.snap.name) + " · " + (snapshot.snap.provisional ? "Mined" : "Finalized") + " · Block " + snapshot.snap.height.toLocaleString()
            : status}</div>
          {snapshot && total === null && <p className="silt-muted">Some balances are unavailable.</p>}
          <button type="button" className="underline" disabled={loading}
            onClick={() => refresh.current?.()}>{loading ? "Refreshing…" : snapshot ? "Refresh balances" : "Retry"}</button>
        </div>}
      </PortfolioHeaderCard>
      {settingsOpen && <SiltNetworkSettings onConnected={() => go("overview")} />}
      {!settingsOpen && area === "activity" && <p>Choose an account to view its recent transactions.</p>}
      {!settingsOpen && area === "markets" && <p>Choose an account to view its markets. Mainnet markets require a registered subnet after the first finalized staking block.{" "}
        <a className="underline" href="https://localnet.siltapp.io/#trade" target="_blank" rel="noopener noreferrer">View the localnet trading replay</a>.
      </p>}
      {all.length === 0 && <p>No Silt accounts in this folder.</p>}
      <ul className="silt-account-list">
        {all.map((a) => (
          <li key={a.address}>
            <button type="button" onClick={() => setAccount(a.address)}>
              <AccountIcon address={a.address} className="silt-identicon" />
              <span className="min-w-0">
                <strong className="block truncate">{a.name || "Account"}</strong>
                <AddressPreview address={a.address} />
              </span>
              <span className="silt-account-access">{
                classicalAddresses.has(a.address) ? "Historical · read only"
                  : a.type === "watch-only" ? "Watch only" : "Account"
              }
                {area === "overview" && <span className="block">{
                  typeof snapshot?.balances.get(a.address) === "bigint"
                    ? <><BalanceNumber value={privateUnits(snapshot.balances.get(a.address))} /> SILT</>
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
  const { all, selected, available, showAll, folderName, classicalAddresses, unavailable } = useSiltSelection()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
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
  const settingsOpen = area === "network" || location.state?.siltNetworkOpen === true
  function toggleSettings() {
    if (area === "network") return go("overview")
    // Keep the current account, page and unfinished form when inspecting network settings.
    setParams(params, { replace: true, state: { ...location.state, siltNetworkOpen: !settingsOpen } })
  }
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
  if (unavailable) return (
    <section id="silt-portfolio" className="flex flex-col gap-4">
      <h1 className="font-bold text-xl">{unavailable} unavailable</h1>
      <p>This {unavailable.toLowerCase()} is no longer in this wallet.</p>
      <Button onClick={() => {
        const next = new URLSearchParams(params)
        for (const field of ["account", "folder", "silt"]) next.delete(field)
        setParams(next, { replace: true })
      }}>View portfolio</Button>
    </section>
  )
  if (showAll) return <AllAccounts key={networkRevision + "/" + (params.get("folder") || "")} all={all} classicalAddresses={classicalAddresses}
    area={area} go={go} setAccount={setAccount} folderName={folderName} settingsOpen={settingsOpen} toggleSettings={toggleSettings} />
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
      hasMultipleAccounts={available.length > 1}
      available={available}
      classicalAddresses={classicalAddresses}
      area={area}
      go={go}
      settingsOpen={settingsOpen}
      toggleSettings={toggleSettings}
      setAccount={setAccount}
    />
  )
}
