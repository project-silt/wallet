// SPDX-License-Identifier: GPL-3.0-or-later
// Stake SILT by nominating validators (plan task D4). Silt's NPoS (silt/NPOS.md): nominators are
// never slashed and unstake at once; rewards are paid per era (24 hours) from that era's snapshot;
// SILT unstaked during an era earns nothing for that era.
import { useMemo, useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import {
  bond,
  bondExtra,
  chill,
  nominate,
  type PayeeChoice,
  payoutStakers,
  setPayee,
  unbond,
  withdrawUnbonded,
} from "../chain/calls"
import type { StakingAccount, ValidatorInfo } from "../chain/staking"
import { formatAmount, parseAmount } from "../chain/units"
import {
  useAccounts,
  useBalance,
  useCurrentAccount,
  useEraRewards,
  useSettings,
  useStakingAccount,
  useStakingChain,
  useValidators,
} from "../hooks"
import { updateSettings } from "../settings"
import {
  type ActionDraft,
  Amount,
  Banner,
  Button,
  Card,
  cx,
  Empty,
  Field,
  Identicon,
  Input,
  ReviewPanel,
  Row,
  Select,
  Spinner,
  shorten,
  Tabs,
} from "../ui"

const MAX_NOMINATIONS = 16
/**
 * SILT kept free when staking, so the account can still pay fees: the nominate step after a
 * bond, and later an unstake. Fees are about 0.0003 SILT each; 0.1 SILT covers hundreds.
 */
export const STAKE_FEE_RESERVE = 100_000_000n
const pct = (x: number) => `${(x * 100).toFixed(x * 100 < 10 ? 2 : 1).replace(/\.?0+$/, "")}%`

function useNames() {
  const accounts = useAccounts()
  return useMemo(() => {
    const m = new Map(accounts?.map((a) => [a.address, a.name ?? ""]))
    return (a: string) => m.get(a) || shorten(a, 6)
  }, [accounts])
}

function payeeText(p: StakingAccount["payee"], name: (a: string) => string) {
  if (!p) return "–"
  if (p.kind === "Staked") return "Added to your stake"
  if (p.kind === "Stash") return "This account, as free SILT"
  if (p.kind === "Account" && p.account) return name(p.account)
  if (p.kind === "None") return "Not paid"
  return p.kind
}

/** Validator list with commission, self-stake and backing; pick up to 16. */
function ValidatorPicker({
  validators,
  picked,
  onChange,
}: {
  validators: ValidatorInfo[]
  picked: string[]
  onChange: (picked: string[]) => void
}) {
  const name = useNames()
  if (!validators.length) return <Empty>No validators are offering to validate yet.</Empty>
  return (
    <Card className="flex flex-col p-1">
      <div className="grid grid-cols-[1.25rem_1fr_3.5rem_4.5rem] gap-2 px-2 py-1 text-[10px] text-sub">
        <span />
        <span>Validator</span>
        <span className="text-right">Comm.</span>
        <span className="text-right">Backing</span>
      </div>
      {validators.map((v) => {
        const on = picked.includes(v.stash)
        const full = !on && picked.length >= MAX_NOMINATIONS
        return (
          <label
            key={v.stash}
            className={cx(
              "grid cursor-pointer grid-cols-[1.25rem_1fr_3.5rem_4.5rem] items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-second",
              (v.blocked || full) && "cursor-not-allowed opacity-50"
            )}
          >
            <input
              type="checkbox"
              checked={on}
              disabled={v.blocked || full}
              onChange={(e) =>
                onChange(
                  e.target.checked ? [...picked, v.stash] : picked.filter((x) => x !== v.stash)
                )
              }
            />
            <span className="flex min-w-0 items-center gap-2">
              <Identicon address={v.stash} size={20} />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-xs">
                  {name(v.stash)}{" "}
                  {v.active ? (
                    <span className="text-[10px] text-accent">active</span>
                  ) : (
                    <span className="text-[10px] text-sub">waiting</span>
                  )}
                </span>
                <span className="text-[10px] text-sub">
                  self-stake {formatAmount(v.selfStake, 0)} · {v.nominators} nominator
                  {v.nominators === 1 ? "" : "s"}
                  {v.blocked ? " · not taking nominations" : ""}
                </span>
              </span>
            </span>
            <span className="text-right text-xs">{pct(v.commission)}</span>
            <span className="text-right text-xs">{formatAmount(v.totalBacking, 0)}</span>
          </label>
        )
      })}
    </Card>
  )
}

function AmountField({
  label,
  value,
  onChange,
  max,
  hint,
  error,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  max: bigint
  hint?: string
  error?: string
}) {
  return (
    <Field
      label={label}
      hint={
        <>
          {hint ?? "Available"}: <Amount grains={max} unit="SILT" />{" "}
          <button
            type="button"
            className="ml-1 text-accent"
            onClick={() => onChange(formatAmount(max, 9).replace(/,/g, ""))}
          >
            Max
          </button>
        </>
      }
      error={error}
    >
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="decimal"
        placeholder="0.0"
      />
    </Field>
  )
}

const parse = (text: string) => {
  try {
    return text ? parseAmount(text) : undefined
  } catch {
    return null
  }
}

export function SiltStaking() {
  const account = useCurrentAccount()
  const chain = useStakingChain()
  const era = chain.data?.activeEra
  const me = useStakingAccount(account?.address, era)
  const validators = useValidators(era)
  const balance = useBalance(account?.address)
  const name = useNames()
  const [tab, setTab] = useState<"validators" | "add" | "unstake" | "rewards">("validators")
  // "Start earning" (Portfolio) opens this screen with the amount filled in.
  const prefill = (useLocation().state as { stakeAmount?: string } | null)?.stakeAmount
  const [amount, setAmount] = useState(prefill ?? "")
  const [payee, setPayeeChoice] = useState<"Staked" | "Stash">("Staked")
  const [picked, setPicked] = useState<string[]>()
  const [draft, setDraft] = useState<ActionDraft>()
  /** a second transaction to offer after the first succeeds */
  const [then, setThen] = useState<ActionDraft>()
  const [stepTwo, setStepTwo] = useState(false)

  const s = me.data
  const activeSet = validators.data?.filter((v) => v.active).map((v) => v.stash) ?? []
  const targets =
    picked ??
    s?.targets ??
    (activeSet.length ? activeSet : (validators.data ?? []).slice(0, 1).map((v) => v.stash))
  const rewards = useEraRewards(
    account?.address,
    s ? [...(s.targets ?? []), ...(s.validating ? [s.stash] : [])] : undefined,
    era
  )
  const free = balance.data?.free ?? 0n
  const stakeable = free > STAKE_FEE_RESERVE ? free - STAKE_FEE_RESERVE : 0n
  const min = chain.data?.minNominatorBond ?? 0n
  const value = parse(amount)

  if (!account) return null
  if (account.type !== "keypair")
    return <Banner kind="info">This address is watch-only. Add its key to stake.</Banner>
  if (chain.isError && !chain.data)
    return (
      <Banner kind="warn">
        This node has no NPoS staking. Staking SILT starts with Silt v2 at block 400,001.
      </Banner>
    )
  if (!chain.data || me.isLoading) return <Spinner />

  if (draft)
    return (
      <>
        {then && (
          <p className="text-sub text-xs">
            Step 1 of 2. After this, you'll review the second step.
          </p>
        )}
        {stepTwo && <p className="text-sub text-xs">Step 1 is done. Step 2 of 2:</p>}
        <ReviewPanel
          // A new draft is a new review: step 2 must not inherit step 1's result.
          key={`${draft.call.pallet}.${draft.call.name}`}
          account={account}
          draft={draft}
          onClose={() => {
            setDraft(undefined)
            setThen(undefined)
            setStepTwo(false)
          }}
          onDone={(o) => {
            if (o.ok && then) {
              setDraft(then)
              setThen(undefined)
              setStepTwo(true)
            } else {
              setAmount("")
              if (o.ok) setPicked(undefined)
            }
          }}
        />
      </>
    )

  const go = (
    call: ActionDraft["call"],
    summary: string,
    spendSilt?: bigint,
    next?: ActionDraft
  ) => {
    setDraft({ call, summary, spendSilt })
    setThen(next)
  }

  const eraStarted = chain.data.eraStart ? new Date(chain.data.eraStart) : null
  const due = (s?.unlocking ?? []).filter((c) => c.era <= (era ?? 0))
  const nominateDraft = (t: string[]): ActionDraft => ({
    call: nominate(t),
    summary: `Nominate ${t.length} validators`,
  })

  // ---- not staking yet: bond, then nominate ----
  if (!s || (s.total === 0n && !s.targets))
    return (
      <>
        <Card>
          <Row label="Era">
            {era}
            {eraStarted ? ` · started ${eraStarted.toLocaleTimeString()}` : ""}
          </Row>
          <Row label="Minimum to nominate">
            <Amount grains={min} unit="SILT" />
          </Row>
        </Card>
        <p className="text-sub text-xs">
          Stake SILT behind validators and earn a share of the 7,200 SILT minted each day. Your SILT
          stays in your account. Nominators are never slashed and can unstake at once.
        </p>
        <AmountField
          label="Amount to stake"
          value={amount}
          onChange={setAmount}
          max={stakeable}
          hint="Available to stake (0.1 SILT stays free for fees)"
          error={
            value === null
              ? "Enter an amount such as 25"
              : value !== undefined && value > stakeable
                ? "More than you can stake"
                : value !== undefined && value < min
                  ? `At least ${formatAmount(min)} SILT`
                  : undefined
          }
        />
        <Field label="Rewards">
          <Select
            value={payee}
            onChange={(e) => setPayeeChoice(e.target.value as "Staked" | "Stash")}
          >
            <option value="Staked">Add to my stake (compounding)</option>
            <option value="Stash">Pay to this account as free SILT</option>
          </Select>
        </Field>
        <h2 className="font-semibold text-sm">Validators ({targets.length} of up to 16)</h2>
        {validators.data ? (
          <ValidatorPicker validators={validators.data} picked={targets} onChange={setPicked} />
        ) : validators.error ? (
          <Banner kind="error">Can't read the validators: {validators.error.message}</Banner>
        ) : (
          <Spinner />
        )}
        <Button
          disabled={!value || value > free || value < min || !targets.length}
          onClick={() =>
            go(
              bond(value!, payee),
              `Stake ${formatAmount(value!)} SILT`,
              value!,
              nominateDraft(targets)
            )
          }
        >
          Review: stake, then nominate
        </Button>
      </>
    )

  // ---- staking ----
  const status = s.validating
    ? "Validator"
    : s.targets?.length
      ? `Nominating ${s.targets.length} validator${s.targets.length === 1 ? "" : "s"}`
      : "Bonded, not nominating"
  const maxUnstake = s.active

  return (
    <>
      <Card>
        <Row label="Staked">
          <Amount grains={s.active} unit="SILT" />
        </Row>
        <Row label="Status">{status}</Row>
        <Row label="Rewards go">{payeeText(s.payee, name)}</Row>
        <Row label="Era">
          {era}
          {eraStarted ? ` · started ${eraStarted.toLocaleTimeString()}` : ""}
        </Row>
        {s.unbondedThisEra > 0n && (
          <p className="pt-1 text-[11px] text-sub">
            You unstaked <Amount grains={s.unbondedThisEra} unit="SILT" /> this era, so it earns
            nothing for era {era}.
          </p>
        )}
      </Card>
      {s.unlocking.length > 0 && (
        <Card className="flex flex-col gap-1">
          <h2 className="font-semibold text-sub text-xs">Unlocking (validator delay)</h2>
          {s.unlocking.map((c) => (
            <Row
              key={`${c.era}-${c.value}`}
              label={c.era <= (era ?? 0) ? "Ready" : `From era ${c.era}`}
            >
              <Amount grains={c.value} unit="SILT" />
            </Row>
          ))}
          {due.length > 0 && (
            <Button
              kind="secondary"
              onClick={() => go(withdrawUnbonded(), "Withdraw unstaked SILT")}
            >
              Withdraw ready SILT
            </Button>
          )}
        </Card>
      )}
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          ["validators", "Validators"],
          ["add", "Add"],
          ["unstake", "Unstake"],
          ["rewards", "Rewards"],
        ]}
      />

      {tab === "validators" && (
        <>
          {validators.data ? (
            <ValidatorPicker validators={validators.data} picked={targets} onChange={setPicked} />
          ) : validators.error ? (
            <Banner kind="error">Can't read the validators: {validators.error.message}</Banner>
          ) : (
            <Spinner />
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button
              kind="secondary"
              disabled={!s.targets?.length && !s.validating}
              onClick={() => go(chill(), "Stop nominating")}
            >
              Stop nominating
            </Button>
            <Button
              disabled={
                !targets.length ||
                s.validating ||
                JSON.stringify([...targets].sort()) ===
                  JSON.stringify([...(s.targets ?? [])].sort())
              }
              onClick={() => setDraft(nominateDraft(targets))}
            >
              {s.targets?.length ? "Change validators" : "Nominate"}
            </Button>
          </div>
          <p className="text-[11px] text-sub">
            Changes take effect at the next election, at the start of an era.
          </p>
        </>
      )}

      {tab === "add" && (
        <>
          <AmountField
            label="Add to stake"
            value={amount}
            onChange={setAmount}
            max={stakeable}
            hint="Available to stake (0.1 SILT stays free for fees)"
            error={
              value === null
                ? "Enter an amount"
                : value !== undefined && value > stakeable
                  ? "More than you can stake"
                  : undefined
            }
          />
          <Field label="Rewards go">
            <Select
              value={s.payee?.kind === "Stash" ? "Stash" : "Staked"}
              onChange={(e) =>
                go(setPayee(e.target.value as PayeeChoice & string), "Change where rewards go")
              }
            >
              <option value="Staked">Add to my stake (compounding)</option>
              <option value="Stash">Pay to this account as free SILT</option>
            </Select>
          </Field>
          <Button
            disabled={!value || value > free}
            onClick={() =>
              go(bondExtra(value!), `Add ${formatAmount(value!)} SILT to stake`, value!)
            }
          >
            Review
          </Button>
        </>
      )}

      {tab === "unstake" && (
        <>
          <AmountField
            label="Unstake"
            hint="Staked"
            value={amount}
            onChange={setAmount}
            max={maxUnstake}
            error={
              value === null
                ? "Enter an amount"
                : value !== undefined && value > maxUnstake
                  ? "More than you have staked"
                  : value !== undefined &&
                      s.targets?.length &&
                      value < maxUnstake &&
                      maxUnstake - value < min
                    ? `While nominating, keep at least ${formatAmount(min)} SILT staked, or unstake all`
                    : undefined
            }
          />
          {s.slowUnbond ? (
            <Banner kind="warn">
              This account is or recently was a validator, so unstaked SILT unlocks after{" "}
              {chain.data.bondingDuration} eras.
            </Banner>
          ) : (
            <Banner kind="info">
              Your SILT is free at once. Unstaking during an era gives up this era's reward on the
              part you unstake.
            </Banner>
          )}
          <Button
            disabled={
              !value ||
              value > maxUnstake ||
              (!!s.targets?.length && value < maxUnstake && maxUnstake - value < min)
            }
            onClick={() => {
              const all = value === maxUnstake
              // A nominator must stop nominating before unstaking everything.
              if (all && s.targets?.length)
                go(chill(), "Stop nominating", undefined, {
                  call: unbond(value!),
                  summary: `Unstake ${formatAmount(value!)} SILT`,
                })
              else go(unbond(value!), `Unstake ${formatAmount(value!)} SILT`)
            }}
          >
            {value !== undefined && value === maxUnstake && s.targets?.length
              ? "Review: stop nominating, then unstake all"
              : "Review"}
          </Button>
        </>
      )}

      {tab === "rewards" && (
        <>
          {rewards.isLoading ? (
            <Spinner />
          ) : !rewards.data?.length ? (
            <Empty>
              No rewards yet. Rewards are counted per era, from the era after you nominate.
            </Empty>
          ) : (
            <Card className="flex flex-col p-1">
              <div className="grid grid-cols-[3rem_1fr_auto_4.5rem] gap-2 px-2 py-1 text-[10px] text-sub">
                <span>Era</span>
                <span>Validator</span>
                <span className="text-right">Reward</span>
                <span />
              </div>
              {rewards.data.map((r) => (
                <div
                  key={`${r.era}-${r.validator}`}
                  className="grid grid-cols-[3rem_1fr_auto_4.5rem] items-center gap-2 px-2 py-1.5 text-xs"
                >
                  <span>{r.era}</span>
                  <span className="truncate">{name(r.validator)}</span>
                  <span className="text-right">{formatAmount(r.amount)} SILT</span>
                  {r.claimed ? (
                    <span className="text-right text-[10px] text-sub">paid</span>
                  ) : (
                    <button
                      type="button"
                      className="text-right text-[11px] text-accent"
                      onClick={() =>
                        go(payoutStakers(r.validator, r.era, r.page), `Pay out era ${r.era}`)
                      }
                    >
                      Pay out
                    </button>
                  )}
                </div>
              ))}
            </Card>
          )}
          <p className="text-[11px] text-sub">
            Rewards through the validators you nominate now, for the last 14 eras. Anyone can pay
            out an era; validators usually do it. Unpaid eras expire after {chain.data.historyDepth}{" "}
            eras.
          </p>
        </>
      )}
    </>
  )
}

/**
 * Portfolio's one-tap "Start earning" card: shown while the account holds enough free SILT to
 * nominate and isn't staking yet, until dismissed. It opens the stake form with the amount (free
 * SILT minus the fee reserve) filled in and the validator already ticked; the user then goes
 * through the normal two-step review.
 */
export function StartEarning({ address }: { address: string }) {
  const chain = useStakingChain()
  const era = chain.data?.activeEra
  const me = useStakingAccount(address, era)
  const validators = useValidators(era)
  const balance = useBalance(address)
  const settings = useSettings()
  const navigate = useNavigate()
  const free = balance.data?.free
  const min = chain.data?.minNominatorBond
  if (free === undefined || min === undefined || me.data !== null || !validators.data?.length)
    return null
  if (settings?.earnDismissed?.includes(address)) return null
  const amount = free > STAKE_FEE_RESERVE ? free - STAKE_FEE_RESERVE : 0n
  if (amount < min || amount === 0n) return null
  const active = validators.data.filter((v) => v.active)
  const validator = (active.length ? active : validators.data)[0]
  const dismiss = () =>
    updateSettings({ earnDismissed: [...(settings?.earnDismissed ?? []), address] })
  return (
    <div data-testid="start-earning">
      <Card className="flex flex-col gap-2">
        <span className="font-semibold text-sm">Start earning</span>
        <p className="text-sm">
          Stake <Amount grains={amount} unit="SILT" /> behind {shorten(validator.stash)}
          {active.length > 1 ? ` and ${active.length - 1} more` : ""}. Your SILT stays in your
          account, nominators are never slashed, and you can unstake at once. 0.1 SILT stays free
          for fees.
        </p>
        <div className="flex gap-2">
          <Button
            onClick={() =>
              navigate("/stake", {
                state: { stakeAmount: formatAmount(amount, 9).replace(/,/g, "") },
              })
            }
          >
            Start earning
          </Button>
          <Button kind="ghost" onClick={dismiss}>
            Not now
          </Button>
        </div>
      </Card>
    </div>
  )
}
