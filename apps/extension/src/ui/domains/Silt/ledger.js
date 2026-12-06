import { getSiltNetwork, publicSiltNetwork, siltNetworkKey } from "@core/domains/accounts/silt-network"
import { privatePreset, privateProfile, scpTrustId } from "./chain/private-profile.js"
// Silt extensions to Talisman's wallet. Only encrypted-keyring code in the background signs.
import { decodeAddress, encodeAddress } from "@polkadot/util-crypto"
import { u8aToHex } from "@polkadot/util"
import {
  accountHoldings,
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
import { scpWalletState } from "./chain/network.js"
import { readBuyPlan, reviewPlan, submitPlan, locatePlanReceipt } from "./chain/plan-rpc.js"
import { buyTerms } from "./chain/plan-input.js"
import { minerRewards } from "./chain/miner-rewards.js"
import { finishTracking } from "./chain/tracking.js"
import { indexedAccountHistory, scanAccountHistory } from "./chain/account-history.js"

export { formatUnits }
export const networkKey = siltNetworkKey
export const publicNetwork = publicSiltNetwork
export const publicOnly = Boolean(publicNetwork)
export const networkPresets = publicNetwork ? [publicNetwork] : [
  { name: "Personal localnet", endpoint: "http://127.0.0.1:9944/" },
  { name: "Private testnet", endpoint: privatePreset },
]
const db = chrome.storage.local

function checkEndpoint(endpoint, pin, profile) {
  const config = endpointConfig(endpoint, pin)
  if (publicNetwork && (config.endpoint !== publicNetwork.endpoint || config.genesis !== publicNetwork.genesis))
    throw new Error("Use the genesis pinned in this Silt wallet build.")
  if (!config.loopback && config.endpoint !== publicNetwork?.endpoint)
    throw new Error("Select a configured Silt network or enter an HTTP loopback endpoint.")
  if (!publicNetwork && config.endpoint.startsWith("https:")) {
    config.privateProfile = privateProfile(profile)
    if (config.privateProfile.endpoint !== config.endpoint || config.privateProfile.genesis !== config.genesis)
      throw new Error("The private endpoint or genesis differs from the imported profile.")
  } else if (!publicNetwork && new URL(config.endpoint).port === "19945") {
    throw new Error("Select Private testnet and import browser-wallet.json to use authenticated RPC.")
  }
  return config
}

export function idFor(address) {
  const publicKey = decodeAddress(address, false, 42)
  if (publicKey.length !== 32 || encodeAddress(publicKey, 42) !== address)
    throw new Error("Enter a Silt prefix-42 receiving address.")
  return u8aToHex(publicKey).slice(2)
}

export async function connect(endpoint, pin, profile, replaceCertificate = false) {
  return navigator.locks.request("silt:connect-network", () => connectPinned(endpoint, pin, profile, replaceCertificate))
}

async function connectPinned(endpoint, pin, profile, replaceCertificate) {
  const config = checkEndpoint(endpoint, pin, profile)
  // A saved private pin covers the socket, including localhost aliases and other URL paths.
  const url = new URL(config.endpoint)
  const identityEndpoint = config.loopback && url.port ? `https://127.0.0.1:${url.port}/` : config.endpoint
  const identityKey = "silt:private-profile:" + identityEndpoint
  const pinKey = "silt:pin:" + config.endpoint
  const saved = await db.get([networkKey, pinKey, identityKey])
  const previous = saved[networkKey]
  const oldPin = saved[pinKey] || (previous?.endpoint === config.endpoint ? previous.genesis : "")
  const previousIdentity = saved[identityKey]
  if (previousIdentity) {
    if (!config.privateProfile) throw new Error("This private endpoint requires its authenticated wallet profile.")
    if (previousIdentity.genesis !== config.genesis) throw new Error("A different private genesis is pinned at this endpoint.")
    if (previousIdentity.scp && scpTrustId(previousIdentity.scp) !== scpTrustId(config.privateProfile.scp))
      throw new Error("The saved SCP quorum and terminal checkpoint differ from the replacement profile.")
    if (previousIdentity.cert !== config.privateProfile.cert && !replaceCertificate)
      throw new Error("Confirm replacing the saved RPC certificate before connecting.")
  }
  if (!config.genesis) config.genesis = oldPin
  const info = await identify(config)
  if (config.privateProfile) await snapshot(config)
  const updates = { [networkKey]: { endpoint: config.endpoint, genesis: info.genesis }, [pinKey]: info.genesis }
  if (config.privateProfile) {
    updates[networkKey].privateProfile = config.privateProfile
    updates[identityKey] = config.privateProfile
  }
  if (previous?.endpoint && previous.genesis && previous.endpoint !== config.endpoint)
    updates["silt:pin:" + previous.endpoint] = previous.genesis
  await db.set(updates)
}

export async function connectedSnapshot() {
  const config = await getSiltNetwork()
  if (!config) return null
  const checked = checkEndpoint(config.endpoint, config.genesis, config.privateProfile)
  if (!checked.genesis) throw new Error("Reconnect and pin the Silt network.")
  return { endpoint: checked.endpoint, privateProfile: checked.privateProfile, snap: await snapshot(checked) }
}

// Address lookups go only to the active Silt endpoint. A private node is scanned
// locally, without sharing the selected account with the public history service.
export async function transactionHistory(address, cursor, signal, blockCache) {
  const config = await getSiltNetwork()
  if (!config) throw new Error("Connect a Silt network to view transaction history.")
  const network = checkEndpoint(config.endpoint, config.genesis, config.privateProfile)
  if (!network.genesis) throw new Error("Reconnect and pin the Silt network.")
  const account = "0x" + idFor(address)
  if (!network.loopback)
    return indexedAccountHistory(network.endpoint, network.genesis, account, cursor, signal)
  const snap = await snapshot(network)
  return scanAccountHistory(snap, account, cursor, signal, blockCache)
}

// All rows in the overview use the same block. Limit concurrent reads for larger wallets.
export async function portfolioFreeBalances(addresses, isCurrent) {
  const connection = await connectedSnapshot()
  if (!connection) return null
  const { snap } = connection
  const balances = new Map()
  for (let i = 0; i < addresses.length && isCurrent(); i += 4) {
    await Promise.all(addresses.slice(i, i + 4).map(async (address) => {
      try {
        balances.set(address, (await accountHoldings(snap, idFor(address))).free)
      } catch {
        balances.set(address, null)
      }
    }))
  }
  return { balances, snap, endpoint: connection.endpoint }
}

export async function ledgerView(address, tab, ticker, subnetCursor, validatorCursor) {
  const connection = await connectedSnapshot()
  if (!connection) return null
  const { endpoint, snap } = connection
  const id = idFor(address)
  snap.scp = await scpWalletState(snap, id, snap.runtime)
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
    endpoint,
    privateProfile: connection.privateProfile,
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

async function resolveRecipient(raw, classicalAddresses) {
  const text = raw.trim()
  if (text.startsWith("bittensor:") || classicalAddresses.has(text))
    throw new Error("This is a historical classical address. Ask the recipient for their ML-DSA-65 Silt address.")
  return { to: idFor(text), address: text }
}

export async function prepare(view, address, input, classicalAddresses) {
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
    const target = await resolveRecipient(to, classicalAddresses)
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
    if (operation === "sell") rows.push(["Quoted proceeds", formatUnits(review.total) + " SILT"], ["Minimum proceeds", formatUnits(review.maxTotal) + " SILT"])
    if (operation === "buy") rows.push(["Quoted cost", formatUnits(review.total) + " SILT"])
    if (operation === "buy" || operation === "bid")
      rows.push(["Maximum order value", formatUnits(review.maxTotal) + " SILT"])
    if (operation === "cancelOrder") rows.push(["Order ID", orderId])
  } else if (kind === "stake") {
    if (validator && ["nominate", "delegate"].includes(operation) && classicalAddresses.has(encodeAddress("0x" + validator, 42)))
      throw new Error("Choose a validator using an ML-DSA-65 Silt account.")
    review = await reviewStake(snap.call, {
      ...base,
      validator: validator || null,
      destination: input.destination ?? null,
      amountInput: amount,
      after,
    })
    rows = [
      ["Action", operation === "join" ? "Permanently bond 10 SILT for attendance" : operation === "setPayee" ? "Change reward destination" : operation],
      ...(operation === "setPayee" ? [] : [["Amount", formatUnits(review.amount) + " " + ticker]]),
      ...(review.destination ? [["Future SILT staking rewards", review.destination === "Staked"
        ? "Automatically add to my stake" : "Keep in free balance"]] : []),
    ]
    if (operation === "join") rows.push(["Attendance", "A credited receipt earns a share. The bond cannot be withdrawn. Quorum membership is authorized separately."])
    if (validator && ["delegate", "undelegate", "nominate"].includes(operation)) rows.push(["Validator", encodeAddress("0x" + validator, 42)])
    if (review.commission != null)
      rows.push(["Validator commission", ((review.commission * 100) / 65535).toFixed(2) + "%"])
    if (operation === "unbond" || operation === "unbondSelf") {
      rows.push(["Free balance", review.instantExit
        ? "Returned in this transaction."
        : "Collect after 32 blocks and release by the election."])
      if (review.instantExit && review.selfExit)
        rows.push(["Network requirement", "Enough validator self-bonds must remain for the next committee. A rejected request can incur the network fee."])
    } else if (operation === "undelegate") {
      rows.push(["Destination", "Your " + ticker + " free balance."])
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
        ...(review.source === "attendance" ? {source:"attendance"} : {}),
        bps: terms.bps,
        maxPrice: terms.maxPrice,
        maxSpend: terms.maxSpend,
      })
      rows = [
        ["Buy", ticker],
        [review.source === "attendance" ? "Share of future SCP attendance earnings" : "Share of SILT staking rewards", String(terms.bps / 100) + "%"],
        ["Price ceiling", formatUnits(terms.perWhole) + " SILT"],
        ["Purchase cap", formatUnits(terms.maxSpend) + " SILT"],
      ]
    } else rows = [["Cancel purchases of", review.plan.ticker]]
  } else throw new Error("Unsupported Silt transaction.")
  return {
    kind,
    address,
    endpoint: view.endpoint,
    privateProfile: view.privateProfile,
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
      const config = await getSiltNetwork()
      if (!stillSelected() || config?.genesis !== review.genesis || config.endpoint !== endpoint || config.privateProfile?.cert !== prepared.privateProfile?.cert)
        throw new Error("Account or network changed. Review the transaction again.")
    }
    await checkSelection()
    const signed = await sign(address, password, kind, request)
    if (signed.account !== review.account)
      throw new Error("The signer returned a different account.")
    await checkSelection()
    const snap = await snapshot(checkEndpoint(endpoint, review.genesis, prepared.privateProfile))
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
