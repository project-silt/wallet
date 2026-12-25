// SPDX-License-Identifier: GPL-3.0-or-later
// Settings → Subnet tools, shown only in subnet developer mode: what siltcli shows miners,
// validators and subnet owners. Everything here reads the chain, except "Register a subnet",
// which opens the same form and review as before.
import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { Button } from "@ui/components/Button"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { useRegisterSubnetModal } from "@ui/domains/TaoDashboard/register/RegisterSubnetModal"
import { earningText } from "@ui/silt/chain/hotkeyEarnings"
import { convertedText } from "@ui/silt/chain/recipients"
import {
  blocksAgoText,
  type EmissionSplit,
  type HotkeyInfo,
  percentText,
  weightsState,
} from "@ui/silt/chain/subnetTools"
import { showAmount } from "@ui/silt/chain/units"
import { amount } from "@ui/silt/format"
import { useShownBlock, useSubnets } from "@ui/silt/hooks"
import { LiveNote } from "@ui/silt/LiveNote"
import { Live } from "@ui/silt/LiveNumber"
import { parseAddress } from "@ui/silt/parseAddress"
import {
  useHotkeyEarnings,
  useHotkeyInfo,
  useHotkeyOwner,
  useNeuronWeights,
  useOwnedHotkeys,
  useSubnetDeveloperMode,
  useSubnetRoles,
  useTakeLimits,
} from "@ui/silt/useSubnetTools"
import { useAccounts } from "@ui/state/accounts"
import { useShortAddress, useShownAddress } from "@ui/state/siltAddresses"
import { cn } from "@ui/util/cn"
import { type FC, type ReactNode, useEffect, useId, useState } from "react"
import { useTranslation } from "react-i18next"
import { Navigate } from "react-router-dom"

export const SubnetToolsPage = () => {
  const on = useSubnetDeveloperMode()
  // nothing here, not even the address, while the mode is off
  if (!on) return <Navigate to="/settings/general" replace />
  return (
    <DashboardLayout sidebar="settings">
      <Content />
    </DashboardLayout>
  )
}

const Content = () => {
  const { t } = useTranslation()
  return (
    <>
      <HeaderBlock
        title={t("Subnet tools")}
        text={t(
          "For miners, validators and subnet owners. These tools only read the chain, except registering a subnet, which you review before signing."
        )}
      />
      <div className="mt-16 flex flex-col gap-12">
        <RegisterSection />
        <HotkeysSection />
        <SubnetSection />
      </div>
    </>
  )
}

const Section: FC<{ title: string; text?: string; testId: string; children: ReactNode }> = ({
  title,
  text,
  testId,
  children,
}) => (
  <section className="flex flex-col gap-6 rounded-sm bg-grey-850 p-8" data-testid={testId}>
    <div>
      <h2 className="font-bold text-body">{title}</h2>
      {text && <p className="mt-2 text-body-secondary text-sm">{text}</p>}
    </div>
    {children}
  </section>
)

const Row: FC<{ label: ReactNode; children: ReactNode; className?: string }> = ({
  label,
  children,
  className,
}) => (
  <div className={cn("flex items-baseline justify-between gap-8 text-sm", className)}>
    <div className="whitespace-nowrap text-body-secondary">{label}</div>
    <div className="min-w-0 truncate text-right text-body">{children}</div>
  </div>
)

const Pending: FC<{ isError?: boolean }> = ({ isError }) => {
  const { t } = useTranslation()
  return isError ? (
    <div className="text-alert-warn text-sm">{t("Couldn't read the chain. Trying again.")}</div>
  ) : (
    <div className="animate-pulse text-body-secondary text-sm">{t("Reading the chain")}</div>
  )
}

const short = (address: string) =>
  address.length > 16 ? `${address.slice(0, 8)}…${address.slice(-6)}` : address

/** An account as an option: its name and its short 5… address, as everywhere else. */
const AccountOption: FC<{ address: string; name?: string }> = ({ address, name }) => {
  const shown = useShortAddress(address)
  return <option value={address}>{name ? `${name} (${shown})` : shown}</option>
}

const Mono: FC<{ address: string }> = ({ address }) => {
  const full = useShownAddress(address) ?? address
  return (
    <span className="select-text font-mono text-xs" title={full}>
      {short(full)}
    </span>
  )
}

const selectClass =
  "h-20 w-full rounded-sm border border-grey-700 bg-grey-900 px-6 text-body text-sm focus:border-grey-500 focus:outline-none"

// ---- registration ----

const RegisterSection = () => {
  const { t } = useTranslation()
  const { open } = useRegisterSubnetModal()
  return (
    <Section
      title={t("Register a subnet")}
      text={t("A new subnet with its own token and market. The price is burned and not refunded.")}
      testId="subnet-tools-register"
    >
      <div>
        <Button small primary onClick={() => open()}>
          {t("Register a subnet")}
        </Button>
      </div>
    </Section>
  )
}

// ---- hotkeys, take and weights ----

const HotkeysSection = () => {
  const { t } = useTranslation()
  const accounts = useAccounts("portfolio")
  const pickId = useId()
  const lookId = useId()
  const [picked, setPicked] = useState<string>()
  const address = picked ?? accounts[0]?.address
  const owned = useOwnedHotkeys(address)
  const limits = useTakeLimits()

  const [typed, setTyped] = useState("")
  const [lookup, setLookup] = useState<{ hotkey?: string; converted?: boolean; error?: string }>({})
  useEffect(() => {
    let live = true
    if (!typed.trim()) {
      setLookup({})
      return
    }
    parseAddress(typed)
      .then((r) => live && setLookup({ hotkey: r.account, converted: r.converted }))
      .catch((e) => live && setLookup({ error: e instanceof Error ? e.message : String(e) }))
    return () => {
      live = false
    }
  }, [typed])

  return (
    <Section
      title={t("Hotkeys")}
      text={t(
        "The hotkeys an account owns, the subnets they are registered on, what they earn, their validator take and the state of their weights."
      )}
      testId="subnet-tools-hotkeys"
    >
      <div className="flex flex-col gap-2">
        <label htmlFor={pickId} className="text-body-secondary text-xs">
          {t("Account")}
        </label>
        <select
          id={pickId}
          className={selectClass}
          value={address ?? ""}
          onChange={(e) => setPicked(e.target.value)}
          disabled={!accounts.length}
        >
          {accounts.map((a) => (
            <AccountOption key={a.address} address={a.address} name={a.name} />
          ))}
        </select>
      </div>

      {!address ? (
        <div className="text-body-secondary text-sm">{t("Add an account first.")}</div>
      ) : owned.data ? (
        owned.data.length ? (
          owned.data.map((h) => <HotkeyCard key={h.hotkey} info={h} />)
        ) : (
          <div className="text-body-secondary text-sm" data-testid="no-hotkeys">
            {t("This account owns no hotkeys.")}
          </div>
        )
      ) : (
        <Pending isError={owned.isError} />
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor={lookId} className="text-body-secondary text-xs">
          {t("Look up any hotkey")}
        </label>
        <input
          id={lookId}
          className={cn(selectClass, "font-mono")}
          placeholder={t("Hotkey address")}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          spellCheck={false}
          autoComplete="off"
        />
        {lookup.error && <div className="text-alert-warn text-xs">{lookup.error}</div>}
        {lookup.hotkey && lookup.converted && (
          <div className="break-all text-body-secondary text-xs" data-testid="address-converted">
            {convertedText(lookup.hotkey)}
          </div>
        )}
      </div>
      {lookup.hotkey && <LookedUp hotkey={lookup.hotkey} />}

      <div className="text-body-secondary text-xs" data-testid="take-limits">
        {limits.data
          ? t("Validator take on this network: {{min}} to {{max}}.", {
              min: percentText(limits.data.min),
              max: percentText(limits.data.max),
            })
          : null}
      </div>
    </Section>
  )
}

const LookedUp: FC<{ hotkey: string }> = ({ hotkey }) => {
  const info = useHotkeyInfo(hotkey)
  const owner = useHotkeyOwner(hotkey)
  if (!info.data) return <Pending isError={info.isError} />
  return <HotkeyCard info={info.data} owner={owner.data ?? null} />
}

const HotkeyCard: FC<{ info: HotkeyInfo; owner?: string | null }> = ({ info, owner }) => {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-4 rounded-sm bg-grey-900 p-6" data-testid="hotkey">
      <Row label={t("Hotkey")}>
        <Mono address={info.hotkey} />
      </Row>
      {owner !== undefined && (
        <Row label={t("Owned by")}>
          {owner ? <Mono address={owner} /> : t("No account claims it")}
        </Row>
      )}
      <Row label={t("Validator take")}>{percentText(info.take)}</Row>
      {info.subnets.length ? (
        info.subnets.map((r) => <NeuronRow key={r.netuid} netuid={r.netuid} hotkey={info.hotkey} />)
      ) : (
        <div className="text-body-secondary text-xs">{t("Not registered on any subnet.")}</div>
      )}
    </div>
  )
}

const NeuronRow: FC<{ netuid: number; hotkey: string }> = ({ netuid, hotkey }) => {
  const { data, isError } = useNeuronWeights(netuid, hotkey)
  const subnets = useSubnets()
  const name = subnets.data?.find((s) => s.netuid === netuid)?.symbol ?? `SN${netuid}`
  return (
    <div
      className="flex flex-col gap-2 border-grey-800 border-t pt-4"
      data-testid="neuron"
      data-netuid={netuid}
    >
      <div className="font-bold text-body text-sm">
        {name === `SN${netuid}` ? name : `${name} · SN${netuid}`}
        {data && <span className="font-normal text-body-secondary"> · UID {data.uid}</span>}
      </div>
      <Earnings netuid={netuid} hotkey={hotkey} unit={name} />
      {!data ? <Pending isError={isError} /> : <WeightsDetails w={data} />}
    </div>
  )
}

/** What the hotkey earns here: from the subnet's last payout, read every 45 seconds. */
/** `unit`: the subnet token's name, "ORCA", as everywhere else in the wallet (BH-31) */
const Earnings: FC<{ netuid: number; hotkey: string; unit: string }> = ({
  netuid,
  hotkey,
  unit,
}) => {
  const { t } = useTranslation()
  const read = useHotkeyEarnings(netuid, hotkey)
  const { data: e, isError } = read
  const lastPayout = useShownBlock(e?.lastPayout || undefined)
  if (e === undefined) return isError ? <Pending isError /> : null
  return (
    <div className="flex flex-col gap-2" data-testid="earnings" data-role={e.role}>
      <div className="text-body text-sm" data-testid="earning-text">
        <Live>{earningText(e)}</Live>
      </div>
      <Row label={t("Role")}>{e.role === "validator" ? t("Validator") : t("Miner")}</Row>
      <Row label={t("Incentive")}>
        <Live>{percentText(e.incentive)}</Live>
      </Row>
      <Row label={t("Dividends")}>
        <Live>{percentText(e.dividends)}</Live>
      </Row>
      <Row label={t("Last payout")}>
        <Live>{`${amount(e.perEpoch, 4)} ${unit}`}</Live>
      </Row>
      <Row label={t("About a day")}>
        <span className="tabular-nums" data-testid="earning-day">
          <Live>
            {`${amount(e.perDay, 4)} ${unit}${
              e.perDay > 0n
                ? e.perDaySilt === null
                  ? ` (${t("no trades yet, so no SILT value")})`
                  : ` (≈ ${amount(e.perDaySilt, 4)} SILT)`
                : ""
            }`}
          </Live>
        </span>
      </Row>
      <Row label={t("Staked on it now")}>
        <Live>{`${amount(e.staked, 4)} ${unit}`}</Live>
      </Row>
      <Row label={t("Subnet last paid out")}>
        {e.lastPayout
          ? `${t("Block {{block}}", { block: lastPayout?.toLocaleString("en-US") ?? "…" })}, ${blocksAgoText(Math.max(0, e.best - e.lastPayout))}`
          : t("Not yet")}
      </Row>
      <div className="text-body-secondary text-xs">
        {t(
          "Worked out from the last payout, every {{blocks}} blocks; the next can be larger or smaller. The chain keeps no total of past earnings: they are added to the stake on the hotkey, together with anything others staked on it.",
          { blocks: e.tempo.toLocaleString("en-US") }
        )}
      </div>
      <LiveNote
        read={{
          refreshing: read.isFetching,
          stale: read.isError,
          retry: () => void read.refetch(),
        }}
      />
    </div>
  )
}

const WeightsDetails: FC<{ w: NonNullable<ReturnType<typeof useNeuronWeights>["data"]> }> = ({
  w,
}) => {
  const { t } = useTranslation()
  const { state, ago } = weightsState(w.lastUpdate, w.best, w.cutoff)
  // shown as chain height + SiltHeightOffset (BH-5); the "ago" stays a count of blocks
  const lastUpdate = useShownBlock(w.lastUpdate)
  return (
    <>
      <Row label={t("Validator permit")}>{w.permit ? t("Yes") : t("No")}</Row>
      <Row label={t("Last weights")}>
        <span
          className={cn(state === "stale" && "text-alert-warn")}
          data-testid="weights-state"
          data-state={state}
        >
          {state === "none"
            ? t("Never set")
            : `${t("Block {{block}}", { block: lastUpdate?.toLocaleString("en-US") ?? "…" })}, ${blocksAgoText(ago ?? 0)}`}
        </span>
      </Row>
      {state !== "none" && (
        <Row label={t("Status")}>
          {state === "active"
            ? t("Active")
            : t("Inactive: older than {{blocks}} blocks", {
                blocks: w.cutoff.toLocaleString("en-US"),
              })}
        </Row>
      )}
      <Row label={t("Weights set on")}>{t("{{count}} miners", { count: w.weights })}</Row>
      <Row label={t("Commit-reveal")}>
        {w.commitReveal
          ? t("On, reveal after {{epochs}} epoch(s)", { epochs: w.revealPeriod })
          : t("Off")}
      </Row>
      {w.commitReveal && (
        <Row label={t("Waiting to be revealed")}>
          {w.pendingCommits + w.timelockedCommits
            ? t("{{count}} commit(s)", { count: w.pendingCommits + w.timelockedCommits })
            : t("None")}
        </Row>
      )}
    </>
  )
}

// ---- a subnet: emissions split and rules ----

const SubnetSection = () => {
  const { t } = useTranslation()
  const subnets = useSubnets()
  const pickId = useId()
  const [picked, setPicked] = useState<number>()
  const netuid = picked ?? subnets.data?.[0]?.netuid
  const roles = useSubnetRoles(netuid)
  const split = (key: keyof EmissionSplit) => roles.data?.split[key] ?? 0

  return (
    <Section
      title={t("Emissions split")}
      text={t(
        "Where a subnet's new tokens go each block: the owner, its validators and its miners. Set by the subnet owner."
      )}
      testId="subnet-tools-subnet"
    >
      <div className="flex flex-col gap-2">
        <label htmlFor={pickId} className="text-body-secondary text-xs">
          {t("Subnet")}
        </label>
        <select
          id={pickId}
          className={selectClass}
          value={netuid ?? ""}
          onChange={(e) => setPicked(Number(e.target.value))}
          disabled={!subnets.data?.length}
        >
          {subnets.data?.map((s) => (
            <option key={s.netuid} value={s.netuid}>
              {s.symbol === `SN${s.netuid}` ? s.symbol : `${s.symbol} · SN${s.netuid}`}
              {s.name ? ` ${s.name}` : ""}
            </option>
          ))}
        </select>
      </div>
      {!roles.data ? (
        <Pending isError={roles.isError || subnets.isError} />
      ) : (
        <>
          <SplitBar split={roles.data.split} />
          <div className="flex flex-col gap-3" data-testid="split">
            {SPLIT_COLOURS.map(([key, colour, label]) =>
              key === "owner" || key === "validators" || key === "miners" || split(key) > 0 ? (
                <Row
                  key={key}
                  label={
                    <span className="flex items-center gap-3">
                      <span className={cn("inline-block size-4 rounded-full", colour)} />
                      {t(label)}
                    </span>
                  }
                >
                  {percentText(split(key))}
                </Row>
              ) : null
            )}
          </div>
          <div className="flex flex-col gap-3 border-grey-800 border-t pt-6" data-testid="rules">
            <Row label={t("Owner account")}>
              <Mono address={roles.data.owner} />
            </Row>
            <Row label={t("Owner hotkey")}>
              <Mono address={roles.data.ownerHotkey} />
            </Row>
            <Row label={t("Neurons")}>
              {t("{{n}} of {{max}}", { n: roles.data.neurons, max: roles.data.maxNeurons })}
            </Row>
            <Row label={t("Validator permits")}>{roles.data.permits}</Row>
            <Row label={t("Neuron registration")}>
              {roles.data.registrationOpen
                ? t("Open, {{price}} SILT burned", {
                    price: showAmount(roles.data.neuronBurn, "up"),
                  })
                : t("Closed")}
            </Row>
            <Row label={t("Tempo")}>
              {t("{{blocks}} blocks", { blocks: roles.data.tempo.toLocaleString("en-US") })}
            </Row>
            <Row label={t("Weights count for")}>
              {t("{{blocks}} blocks", { blocks: roles.data.cutoff.toLocaleString("en-US") })}
            </Row>
            <Row label={t("Commit-reveal")}>
              {roles.data.commitReveal
                ? t("On, reveal after {{epochs}} epoch(s)", { epochs: roles.data.revealPeriod })
                : t("Off")}
            </Row>
          </div>
        </>
      )}
    </Section>
  )
}

const SPLIT_COLOURS: [keyof EmissionSplit, string, string][] = [
  ["owner", "bg-primary", "Owner"],
  ["validators", "bg-[#6aa7ff]", "Validators"],
  ["miners", "bg-[#7bd88f]", "Miners"],
  ["burned", "bg-alert-warn", "Burned"],
  ["recycled", "bg-grey-500", "Recycled"],
  ["other", "bg-grey-700", "Other"],
]

const SplitBar: FC<{ split: EmissionSplit }> = ({ split }) => (
  <div className="flex h-4 w-full overflow-hidden rounded-xs bg-grey-800" aria-hidden>
    {SPLIT_COLOURS.map(([key, colour]) =>
      split[key] > 0 ? (
        <div key={key} className={colour} style={{ width: `${split[key] * 100}%` }} />
      ) : null
    )}
  </div>
)
