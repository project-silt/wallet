// SPDX-License-Identifier: GPL-3.0-or-later
// Bond one consensus seat (10 SILT, permanent). The seat key lives on the validator's node,
// never in the wallet: the node prints the public key and signs the proof of possession.
import { useEffect, useState } from "react"
import { bondSeat } from "../chain/calls"
import { formatAmount } from "../chain/units"
import { useBalance, useChainInfo, useConsensus, useCurrentAccount, useSeat } from "../hooks"
import {
  type ActionDraft,
  Amount,
  Banner,
  Button,
  Card,
  Copy,
  errorText,
  Field,
  ReviewPanel,
  Row,
  Screen,
} from "../ui"

const textareaClass =
  "w-full rounded-xl border border-line bg-second p-3 font-mono text-[11px] text-text outline-none focus:border-accent"

export function Seat() {
  const account = useCurrentAccount()
  const seat = useSeat(account?.address)
  const consensus = useConsensus()
  const info = useChainInfo()
  const balance = useBalance(account?.address)
  const [keyHash, setKeyHash] = useState("<KEY_HASH>")
  const [publicKey, setPublicKey] = useState("")
  const [pop, setPop] = useState("")
  const [error, setError] = useState<string>()
  const [draft, setDraft] = useState<ActionDraft>()
  useEffect(() => setError(undefined), [])

  if (!account) return null
  if (draft)
    return (
      <Screen title="Bond a seat" back="/seat">
        <ReviewPanel account={account} draft={draft} onClose={() => setDraft(undefined)} />
      </Screen>
    )

  const bond = consensus.data?.bond ?? 10_000_000_000n
  const command = `node-subtensor seat-key sign-pop --key-hash ${keyHash} --account ${account.address} --genesis ${info.data?.genesis ?? "<GENESIS>"}`

  return (
    <Screen title="Consensus seat">
      <Card>
        <Row label="Seats">
          {consensus.data
            ? `${consensus.data.seats} bonded · ${consensus.data.eligible} eligible`
            : "…"}
        </Row>
        <Row label="Epoch">{consensus.data?.epoch ?? "…"}</Row>
        <Row label="Bond">{formatAmount(bond)} SILT, permanent</Row>
      </Card>
      {seat.data ? (
        <Card>
          <h2 className="mb-1 font-semibold text-sm">Your seat #{seat.data.id}</h2>
          <Row label="Status">{seat.data.status}</Row>
          <Row label="Key generation">{seat.data.keyGen}</Row>
          <Row label="Bonded at block">#{seat.data.bondedAt.toLocaleString()}</Row>
          <Row label="Missed led slots">{seat.data.missedLedSlots}</Row>
          <Row label="Missed vote sets">{seat.data.missedVoteSets}</Row>
        </Card>
      ) : (
        <>
          <Banner kind="warn">
            A seat bonds exactly {formatAmount(bond)} SILT for good: it is not returned. One seat
            per account. Your node must check in each epoch.
          </Banner>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sub text-xs">
            <li>
              On your validator node, run{" "}
              <code className="text-text">node-subtensor seat-key generate</code>. Paste the{" "}
              <em>public</em> key below.
            </li>
            <li>
              Run this on the node (with the key hash it printed) and paste its output as the proof:
              <div className="mt-1 flex items-start gap-2">
                <code className="block flex-1 break-all rounded-lg bg-second p-2 text-[11px] text-text">
                  {command}
                </code>
                <Copy text={command} />
              </div>
            </li>
          </ol>
          <Field label="Key hash (optional, fills the command)">
            <input
              className={textareaClass}
              value={keyHash === "<KEY_HASH>" ? "" : keyHash}
              onChange={(e) => setKeyHash(e.target.value.trim() || "<KEY_HASH>")}
            />
          </Field>
          <Field label="Seat public key (1952-byte ML-DSA-65, hex)">
            <textarea
              rows={3}
              className={textareaClass}
              value={publicKey}
              onChange={(e) => setPublicKey(e.target.value)}
            />
          </Field>
          <Field label="Proof of possession (3309 bytes, hex)">
            <textarea
              rows={3}
              className={textareaClass}
              value={pop}
              onChange={(e) => setPop(e.target.value)}
            />
          </Field>
          {balance.data && balance.data.free < bond && (
            <Banner kind="warn">
              You have <Amount grains={balance.data.free} unit="SILT" />. Bonding needs{" "}
              {formatAmount(bond)} SILT plus the fee.
            </Banner>
          )}
          {error && <Banner kind="error">{error}</Banner>}
          <Button
            disabled={!publicKey || !pop}
            onClick={() => {
              try {
                setDraft({
                  call: bondSeat(publicKey, pop),
                  summary: `Bond a consensus seat (${formatAmount(bond)} SILT)`,
                  lines: [
                    ["Bond", <Amount key="b" grains={bond} unit="SILT (permanent)" />],
                    ["Seat key", `${publicKey.trim().replace(/^0x/, "").slice(0, 16)}…`],
                  ],
                  spendSilt: bond,
                })
              } catch (e) {
                setError(errorText(e))
              }
            }}
          >
            Review bond
          </Button>
        </>
      )}
    </Screen>
  )
}
