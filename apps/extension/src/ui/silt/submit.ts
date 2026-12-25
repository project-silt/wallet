// SPDX-License-Identifier: GPL-3.0-or-later
// Review → sign → submit. The page builds the exact bytes; the background signs them with the
// account's key (which never leaves the background) after the user confirms.
import type { Account } from "@talismn/keyring"
import { api } from "../api"
import { fromHex, NodeError, type SiltClient, type TxOutcome, toHex } from "./chain/client"
import { type DecodedCall, transferOf } from "./chain/describe"
import { exactBytes } from "./chain/exactBytes"
import { assertRecipientsCleared, type Cleared } from "./chain/recipients"
import { assembleLegacyTx, assembleTx, type PreparedTx, prepareTx, type SiltCall } from "./chain/tx"
import {
  forgetSent,
  isMainnet,
  readSent,
  recordResult,
  recordSent,
  type Sent,
  STILL_SENDING,
} from "./settings"

/**
 * A prepared transaction and the wallet's own decoding of its call bytes. The review screen
 * describes `decoded`, never the caller's summary, so the user approves what is signed.
 */
export type Review = { tx: PreparedTx; call: SiltCall; summary: string; decoded: DecodedCall }

export const WRONG_CHAIN =
  "The wallet moved to another network since this was prepared. Nothing was signed. Start again."

export async function review(
  client: SiltClient,
  account: Account,
  call: SiltCall,
  summary: string,
  /** the chain a site asked for; the review is refused on any other */
  genesis?: string
): Promise<Review> {
  const tx = await prepareTx(client, account.address, call)
  if (genesis && genesis.toLowerCase() !== tx.genesis.toLowerCase()) throw new Error(WRONG_CHAIN)
  const rt = await client.runtime()
  const decoded = rt.decodeCall(tx.call) as DecodedCall
  // byte fields from the raw bytes, never guessed as text; a call that can't be walked gets
  // none, and a review that needs them refuses it (exactBytes.ts)
  try {
    decoded.exact_bytes = exactBytes(rt, tx.call, decoded.call_args)
  } catch {}
  return { tx, call, summary, decoded }
}

/**
 * What became of a transaction. "unknown": it may have reached the network and nothing is known
 * yet, so it must never be offered again. "unread": it is in this block, but the wallet couldn't
 * read whether it succeeded, so it counts as sent. "expired": its time ran out without it being in any
 * block, so it can't happen any more and nothing was paid.
 */
export type SendResult =
  | { status: "in-block" | "failed"; hash: `0x${string}`; outcome: TxOutcome }
  | { status: "unread"; hash: `0x${string}`; blockNumber: number; blockHash: `0x${string}` }
  | { status: "unknown"; hash: `0x${string}`; sent: Sent }
  | { status: "expired"; hash: `0x${string}` }

/**
 * Answers with which the node turned a transaction down without taking it: 1010 invalid,
 * 1011 validity unknown, 1014 priority too low, 1016 immediately dropped. Anything else, 1013
 * "already imported" and a lost connection included, may mean the node has it.
 */
const TURNED_DOWN = new Set([1010, 1011, 1014, 1016])

async function finish(sent: Sent, outcome: TxOutcome): Promise<SendResult> {
  const status = outcome.ok ? "in-block" : "failed"
  // The payment is made whatever happens to the wallet's own notes. If they can't be written,
  // both stay as they were and the result is looked up again later.
  await recordResult(sent, {
    status,
    blockNumber: outcome.blockNumber,
    blockHash: outcome.blockHash,
    error: outcome.error,
    fee: outcome.fee?.toString(),
  }).catch(() => {})
  return { status, hash: sent.hash, outcome }
}

/**
 * Signs and sends a reviewed transaction, once. Rejects only when nothing was sent; from the
 * moment it goes to the node the answer is a result, "unknown" included (audit UR-1).
 */
/** W7 W45-3: a site's call was checked against one runtime and would be signed for another. */
export const SPEC_CHANGED =
  "Silt was upgraded after the site asked for this. Nothing was signed. Ask the site again."

export async function signAndSubmit(
  client: SiltClient,
  account: Account,
  r: Review,
  hooks: {
    onSubmitted?: (hash: `0x${string}`) => void
    request?: string
    /** a site's request: the runtime spec it was checked against */
    specVersion?: number
  } = {},
  /**
   * Recipients the user may pay without the stop screen: the wallet's own accounts, and unknown
   * ones the user confirmed (ADDRESS-RULE-DEC17.md); a pasted silt_ gets no pass. Checked here as
   * well as on screen, so no path can sign around it.
   */
  cleared: Omit<Cleared, "isMainnet"> & { confirmed?: string[] } = { own: [] }
): Promise<SendResult> {
  if (account.type !== "keypair")
    throw new Error("This address is watch-only. Add its key to sign.")
  // A review is for one chain. The same call must never be signed for another (audit MC-1).
  if ((await client.genesisHash()) !== r.tx.genesis) throw new Error(WRONG_CHAIN)
  if (await readSent(r.tx.genesis, account.address)) throw new Error(STILL_SENDING)
  await assertRecipientsCleared(client, r.decoded, {
    ...cleared,
    isMainnet: await isMainnet(r.tx.genesis),
  })
  // Prepared transactions are mortal for 64 blocks; refresh a stale one.
  const best = await client.bestNumber()
  const tx = best - r.tx.era.current > 48 ? await prepareTx(client, account.address, r.call) : r.tx
  if (tx.genesis !== r.tx.genesis) throw new Error(WRONG_CHAIN)
  // A refreshed transaction must carry the very call the user reviewed.
  if (tx.callHex !== r.tx.callHex)
    throw new Error("The chain's runtime changed since you reviewed this. Review it again.")
  // A site's call is signed only for the runtime it was checked against (W45-3).
  if (hooks.specVersion !== undefined && tx.specVersion !== hooks.specVersion)
    throw new Error(SPEC_CHANGED)
  const { signature } = await api.siltSign({
    address: account.address,
    payload: toHex(tx.payload),
    generation: "0",
    summary: r.summary,
  })
  const [xt, xtHash] =
    account.curve === "silt-legacy-mldsa65"
      ? assembleLegacyTx(tx, fromHex(signature))
      : await assembleTx(client, tx, fromHex(signature))
  const hash = toHex(xtHash)
  const transfer = transferOf(r.decoded)
  const birth = client.core.eraBirth(tx.era.period, tx.era.current)
  const sent: Sent = {
    hash,
    xt: toHex(xt),
    signer: account.address,
    genesis: tx.genesis,
    title: r.summary,
    ...(hooks.request && { request: hooks.request }),
    ...(transfer && { transfer }),
    from: birth,
    until: birth + tx.era.period,
  }
  // Noted before it goes out, so closing the wallet can't hide that it was sent.
  await recordSent(sent)
  // Once the node has taken it, a later answer can't mean it was turned down (audit RS-3).
  let taken = false
  const onSubmitted = () => {
    taken = true
    hooks.onSubmitted?.(hash)
  }
  try {
    return await finish(sent, await client.submitAndWatch(xt, xtHash, { onSubmitted }))
  } catch (e) {
    if (!taken && e instanceof NodeError && TURNED_DOWN.has(e.code)) {
      await forgetSent(sent).catch(() => {})
      throw e
    }
    return { status: "unknown", hash, sent }
  }
}

/**
 * Looks for a sent transaction on the chain it was sent to. Undefined: still unknown. It is only
 * given up once every block it could be in is final and was read. Rejects when the chain can't be
 * read, which says nothing about the transaction.
 */
export async function settle(client: SiltClient, sent: Sent): Promise<SendResult | undefined> {
  if ((await client.genesisHash()) !== sent.genesis) throw new Error(WRONG_CHAIN)
  const finalized = await client.finalizedNumber()
  const last = Math.min(await client.bestNumber(), sent.until)
  let missing: number | undefined
  for (let n = last; n >= sent.from; n--) {
    const blockHash = await client.call<`0x${string}` | null>("chain_getBlockHash", [n])
    const found =
      blockHash &&
      (await client.call<{ block: { extrinsics: string[] } } | null>("chain_getBlock", [blockHash]))
    if (!found) {
      missing = n
      continue
    }
    if (!found.block.extrinsics.includes(sent.xt)) continue
    const read = () => client.outcomeIn(blockHash, sent.xt, sent.hash)
    try {
      // Twice: the first may only have found the connection gone.
      return await finish(sent, await read().catch(read))
    } catch (e) {
      // While it is recent, a lost connection is worth another look. But it is in a block: that
      // is a result, never "can't be looked up" (audit RS-1).
      if (!(e instanceof NodeError) && finalized < sent.until) throw e
      const unread = { status: "unread", blockNumber: n, blockHash } as const
      await recordResult(sent, unread).catch(() => {})
      return { ...unread, hash: sent.hash }
    }
  }
  if (missing !== undefined) throw new Error(`Block ${missing} can't be read`)
  if (finalized < sent.until) return undefined
  await recordResult(sent, { status: "expired" }).catch(() => {})
  return { status: "expired", hash: sent.hash }
}

/** How long after its last possible block a transaction nobody can look up stops holding others. */
const GIVE_UP = 1_000

/** Whether an earlier transaction no longer stands in the way of a new one. */
export async function isOver(client: SiltClient, sent: Sent): Promise<boolean> {
  try {
    return !!(await settle(client, sent))
  } catch {
    // Its blocks can't be read, for example because the node no longer keeps them. It can't land
    // any more either way.
    const finalized = await client.finalizedNumber().catch(() => 0)
    if (finalized < sent.until + GIVE_UP) return false
    await recordResult(sent, { status: "unknown" })
    return true
  }
}
