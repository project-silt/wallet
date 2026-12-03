// Silt extensions to Talisman's wallet. Only encrypted-keyring code in the background signs.
import { decodeAddress, encodeAddress } from "@polkadot/util-crypto"
import { u8aToHex } from "@polkadot/util"
import {
  accounts,
  endpointConfig,
  formatUnits,
  identify,
  market,
  snapshot,
  subnetPage,
} from "./chain/network.js"
import { feeRows, feeInstruction } from "./chain/fee-payment.js"
import { reviewTransfer, submitTransfer } from "./chain/send-rpc.js"
import { reviewTrade, submitTrade } from "./chain/trade-rpc.js"
import { readStake, reviewStake, submitStake } from "./chain/staking-rpc.js"
import { readBuyPlan, reviewPlan, submitPlan, locatePlanReceipt } from "./chain/plan-rpc.js"
import { buyTerms } from "./chain/plan-input.js"
import { minerRewards } from "./chain/miner-rewards.js"
import { finishTracking } from "./chain/tracking.js"

export { formatUnits }
export const networkKey = "silt:network"
export const localEndpoint = "http://127.0.0.1:9944"
const publicTestnet = typeof __SILT_PUBLIC_TESTNET__ === "undefined" ? null : __SILT_PUBLIC_TESTNET__
export const networkPresets = [
  { name: "Personal localnet", endpoint: localEndpoint + "/" },
  { name: "Private testnet", endpoint: "http://127.0.0.1:19945/" },
  ...(publicTestnet ? [{ name: "Public testnet", ...publicTestnet }] : []),
]
const db = chrome.storage.local

function checkEndpoint(endpoint, pin) {
  const config = endpointConfig(endpoint, pin)
  if (!config.loopback && (config.endpoint !== publicTestnet?.endpoint || config.genesis !== publicTestnet.genesis))
    throw new Error("Select a configured Silt network or enter an HTTP loopback endpoint.")
  return config
}

export function idFor(address) {
  const publicKey = decodeAddress(address, false, 42)
  if (publicKey.length !== 32 || encodeAddress(publicKey, 42) !== address)
    throw new Error("Enter a Silt prefix-42 receiving address.")
  return u8aToHex(publicKey).slice(2)
}

export async function connect(endpoint, pin) {
  const config = checkEndpoint(endpoint, pin)
  const pinKey = "silt:pin:" + config.endpoint
  const saved = await db.get([networkKey, pinKey])
  const previous = saved[networkKey]
  const oldPin = saved[pinKey] || (previous?.endpoint === config.endpoint ? previous.genesis : "")
  if (!config.genesis) config.genesis = oldPin
  const info = await identify(config)
  const updates = { [networkKey]: { endpoint: config.endpoint, genesis: info.genesis }, [pinKey]: info.genesis }
  if (previous?.endpoint && previous.genesis && previous.endpoint !== config.endpoint)
    updates["silt:pin:" + previous.endpoint] = previous.genesis
  await db.set(updates)
}

export async function ledgerView(address, tab, ticker, subnetCursor, validatorCursor) {
  const config = (await db.get(networkKey))[networkKey]
  if (!config) return null
  const checked = checkEndpoint(config.endpoint, config.genesis)
  if (!checked.genesis) throw new Error("Reconnect and pin the Silt network.")
  const snap = await snapshot(checked)
  const id = idFor(address)
  const [wallet, tokens] = await Promise.all([
    accounts(snap, id),
    subnetPage(snap, subnetCursor, 16),
  ])
  const asset = (ticker !== "SILT" && ticker) || tokens.tickers[0] || ""
  const book =
    asset && tokens.tickers.includes(asset) && ["markets", "overview", "send"].includes(tab)
      ? await market(snap, asset, id)
      : null
  const stake =
    snap.pos && tab === "stake"
      ? await readStake(snap, id, ticker || "SILT", validatorCursor)
      : null
  const plan = snap.pos && tab === "plans" ? await readBuyPlan(snap.call, id, snap.at) : null
  const rewards =
    snap.pos && tab === "rewards" && asset ? await minerRewards(snap, asset, id) : null
  const { pending, receipt } = await readReceipt(snap, id)
  return {
    endpoint: checked.endpoint,
    snap,
    wallet,
    tokens,
    asset,
    book,
    stake,
    plan,
    rewards,
    pending,
    receipt,
  }
}

const pendingKey = (genesis, id) => "silt:pending:" + genesis + ":" + id
const receiptKey = (genesis, id) => "silt:receipt:" + genesis + ":" + id

async function readReceipt(snap, id) {
  const pKey = pendingKey(snap.genesis, id),
    rKey = receiptKey(snap.genesis, id)
  const store = await db.get([pKey, rKey])
  const pending = store[pKey]
  if (!pending) return { receipt: store[rKey], pending: null }
  const verified = await locatePlanReceipt(snap.call, pending)
  if (!verified) return { pending, receipt: store[rKey] }
  const result = await finishTracking(db, navigator.locks, pKey, rKey, pending, {
    ...verified,
    kind: pending.kind,
    hash: pending.extrinsic_hash,
  })
  return { pending: result.pending, receipt: result.receipt }
}

export async function forgetPending(genesis, address, expected) {
  const id = idFor(address)
  return finishTracking(
    db,
    navigator.locks,
    pendingKey(genesis, id),
    receiptKey(genesis, id),
    expected,
    null
  )
}

async function resolveRecipient(raw, knownLinked) {
  const text = raw.trim()
  if (!text.startsWith("bittensor:")) {
    if (knownLinked.includes(text))
      throw new Error(
        "This is a linked Bittensor address. Use the Silt receiving address, or specify bittensor: before the address."
      )
    return { to: idFor(text), address: text }
  }
  const publicKey = decodeAddress(text.slice(10), false, 42)
  if (publicKey.length !== 32 || encodeAddress(publicKey, 42) !== text.slice(10))
    throw new Error("Invalid linked Bittensor address.")
  const prefix = new TextEncoder().encode("silt-sr25519-account-v16\0")
  const source = new Uint8Array(prefix.length + publicKey.length)
  source.set(prefix)
  source.set(publicKey, prefix.length)
  const target = new Uint8Array(await crypto.subtle.digest("SHA-384", source)).slice(0, 32)
  return { to: u8aToHex(target).slice(2), address: encodeAddress(target, 42) }
}

export async function prepare(view, address, input, knownLinked) {
  const { snap } = view,
    account = idFor(address)
  const {
    kind,
    ticker,
    operation,
    amount,
    limit,
    to,
    validator,
    percent,
    cap,
    orderId,
    feeTicker,
    after,
  } = input
  const feeChoice = {
    mode: input.feeMode || "auto",
    ticker: feeTicker || (ticker !== "SILT" ? ticker : view.asset),
  }
  const base = { genesis: snap.genesis, account, ticker, operation, feeChoice }
  let review, request, rows
  if (kind === "transfer") {
    const target = await resolveRecipient(to, knownLinked)
    review = await reviewTransfer(snap.call, { ...base, to: target.to, amountInput: amount })
    rows = [
      ["To · Silt receiving address", target.address],
      ["Amount", formatUnits(review.request.amount) + " " + ticker],
    ]
  } else if (kind === "trade") {
    review = await reviewTrade(snap.call, {
      ...base,
      quantityInput: amount,
      priceInput: limit,
      orderId,
    })
    rows = [
      ["Order", operation],
      ["Quantity", formatUnits(review.quantity) + " " + ticker],
      ["Limit price", formatUnits(review.pricePerWhole) + " SILT per " + ticker],
    ]
    if (operation === "buy") rows.push(["Quoted cost", formatUnits(review.total) + " SILT"])
    if (operation === "buy" || operation === "bid")
      rows.push(["Maximum order value", formatUnits(review.maxTotal) + " SILT"])
    if (operation === "cancelOrder") rows.push(["Order ID", orderId])
  } else if (kind === "stake") {
    review = await reviewStake(snap.call, {
      ...base,
      validator: validator || null,
      amountInput: amount,
      after,
    })
    rows = [
      ["Action", operation],
      ["Amount", formatUnits(review.amount) + " " + ticker],
    ]
    if (validator) rows.push(["Validator", encodeAddress("0x" + validator, 42)])
    if (review.commission != null)
      rows.push(["Validator commission", ((review.commission * 100) / 65535).toFixed(2) + "%"])
    if (operation === "unbond" || operation === "unbondSelf") {
      rows.push(["Spendable SILT", review.instantExit
        ? "Returned in this transaction."
        : "Collect after 32 blocks and release by the election."])
      if (review.instantExit && review.selfExit)
        rows.push(["Network requirement", "Enough validator self-bonds must remain for the next committee. A rejected request can incur the network fee."])
    } else if (operation === "undelegate") {
      rows.push(["Destination", "Spendable " + ticker + " in this account."])
    }
    if (review.selfExit)
      rows.push(["Remaining self-bond", formatUnits(review.selfExit.remaining) + " SILT"])
    if (review.currentCommission != null && review.currentCommission !== review.commission)
      rows.push([
        "Current epoch commission",
        ((review.currentCommission * 100) / 65535).toFixed(2) + "%",
      ])
    if (review.selfExit?.elected)
      rows.push([
        "Signing duties",
        review.selfExit.sole && !review.instantExit
          ? "You are the only elected validator. Keep signing until a replacement is elected. Stopping can halt finality and delay your withdrawal."
          : "Keep signing while you are elected.",
      ])
  } else if (kind === "plan") {
    review = await reviewPlan(snap.call, base)
    request = {
      operation,
      genesis: review.genesis,
      nonce: review.nonce,
      ...feeInstruction(review.feeQuote),
    }
    if (operation === "configure") {
      const terms = buyTerms(percent, limit, cap, review.lotSize)
      Object.assign(request, {
        ticker,
        bps: terms.bps,
        maxPrice: terms.maxPrice,
        maxSpend: terms.maxSpend,
      })
      rows = [
        ["Buy", ticker],
        ["Share of SILT staking rewards", String(terms.bps / 100) + "%"],
        ["Price ceiling", formatUnits(terms.perWhole) + " SILT"],
        ["Purchase cap", formatUnits(terms.maxSpend) + " SILT"],
      ]
    } else rows = [["Cancel purchases of", review.plan.ticker]]
  } else throw new Error("Unsupported Silt transaction.")
  return {
    kind,
    address,
    endpoint: view.endpoint,
    review,
    request: request || review.request,
    rows: [
      ["From", address],
      ["Network", snap.name],
      ...rows,
      ...feeRows(review),
      ["Finalized block", String(review.height)],
    ],
  }
}

const submitters = {
  transfer: submitTransfer,
  trade: submitTrade,
  stake: submitStake,
  plan: submitPlan,
}
export async function submit(prepared, password, sign, stillSelected) {
  const { review, kind, request, address, endpoint } = prepared
  const key = pendingKey(review.genesis, review.account)
  await navigator.locks.request(key, { ifAvailable: true }, async (lock) => {
    if (!lock || (await db.get(key))[key])
      throw new Error("This account already has a pending transaction.")
    async function checkSelection() {
      const config = (await db.get(networkKey))[networkKey]
      if (!stillSelected() || config?.genesis !== review.genesis || config.endpoint !== endpoint)
        throw new Error("Account or network changed. Review the transaction again.")
    }
    await checkSelection()
    const signed = await sign(address, password, kind, request)
    if (signed.account !== review.account)
      throw new Error("The signer returned a different account.")
    await checkSelection()
    const snap = await snapshot(endpointConfig(endpoint, review.genesis))
    const pending = {
      kind,
      account: review.account,
      genesis: review.genesis,
      height: review.height,
      block: review.block,
      nonce: review.nonce,
      fee: review.fee,
      ...(review.feeQuote ? { feeQuote: review.feeQuote } : {}),
      ...signed,
    }
    await checkSelection()
    await db.set({ [key]: pending })
    try {
      await submitters[kind](snap.call, review, signed)
    } catch (error) {
      if (error.mayHaveBeenSubmitted === false) await db.remove(key)
      throw error
    }
  })
}
