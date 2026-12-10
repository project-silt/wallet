// SPDX-License-Identifier: GPL-3.0-or-later
// Review → sign → submit. The page builds the exact bytes; the background signs them with the
// account's key (which never leaves the background) after the user confirms.
import type { Account } from "@talismn/keyring"
import { api } from "../api"
import type { SiltClient, TxOutcome } from "./chain/client"
import { fromHex, toHex } from "./chain/client"
import type { DecodedCall } from "./chain/describe"
import { assembleLegacyTx, assembleTx, type PreparedTx, prepareTx, type SiltCall } from "./chain/tx"
import { recordActivity } from "./settings"

/**
 * A prepared transaction and the wallet's own decoding of its call bytes. The review screen
 * describes `decoded`, never the caller's summary, so the user approves what is signed.
 */
export type Review = { tx: PreparedTx; call: SiltCall; summary: string; decoded: DecodedCall }

export async function review(
  client: SiltClient,
  account: Account,
  call: SiltCall,
  summary: string
): Promise<Review> {
  const tx = await prepareTx(client, account.address, call)
  const decoded = (await client.runtime()).decodeCall(tx.call) as DecodedCall
  return { tx, call, summary, decoded }
}

export async function signAndSubmit(
  client: SiltClient,
  account: Account,
  r: Review,
  hooks: { onSubmitted?: (hash: `0x${string}`) => void } = {}
): Promise<TxOutcome> {
  if (account.type !== "keypair")
    throw new Error("This address is watch-only. Add its key to sign.")
  // Prepared transactions are mortal for 64 blocks; refresh a stale one.
  const best = await client.bestNumber()
  const tx = best - r.tx.era.current > 48 ? await prepareTx(client, account.address, r.call) : r.tx
  // A refreshed transaction must carry the very call the user reviewed.
  if (tx.callHex !== r.tx.callHex)
    throw new Error("The chain's runtime changed since you reviewed this. Review it again.")
  const { signature } = await api.siltSign({
    address: account.address,
    payload: toHex(tx.payload),
    generation: "0",
    summary: r.summary,
  })
  const [xt, hash] =
    account.curve === "silt-legacy-mldsa65"
      ? assembleLegacyTx(tx, fromHex(signature))
      : await assembleTx(client, tx, fromHex(signature))
  const outcome = await client.submitAndWatch(xt, hash, {
    onSubmitted: () => hooks.onSubmitted?.(toHex(hash)),
  })
  await recordActivity(account.address, {
    hash: outcome.hash,
    genesis: await client.genesisHash(),
    blockNumber: outcome.blockNumber,
    blockHash: outcome.blockHash,
    title: r.summary,
    ok: outcome.ok,
    error: outcome.error,
    fee: outcome.fee?.toString(),
    at: Date.now(),
  })
  return outcome
}
