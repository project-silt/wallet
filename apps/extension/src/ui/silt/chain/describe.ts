// SPDX-License-Identifier: GPL-3.0-or-later
// Plain-word previews (plan task D7). The review screen decodes the exact call bytes it is about
// to sign and describes them here, so what the user approves is what the chain receives,
// whichever screen or site asked for it. A call this file can't describe is not signed.
import type { Offer } from "./reads"
import {
  alphaUnit,
  formatAmount,
  formatPrice,
  showAmount,
  showExact,
  showPrice,
  signingUnit,
  toBig,
} from "./units"
import type { ValidatorLabels } from "./validatorNames"

/** A call as bittensor-core's `Runtime.decodeCall` returns it. */
export type DecodedCall = {
  call_module: string
  call_function: string
  call_args: { name: string; type: string; value: unknown }[]
  /** the call's byte fields read from its raw bytes, always hex (exactBytes.ts); set by review() */
  exact_bytes?: Record<string, `0x${string}`>
}

export type DescribeContext = {
  /** ticker for a subnet's alpha, e.g. "ORCA", else "SN12" */
  symbol?: (netuid: number) => string
  /** a saved or own account name for an address */
  nameOf?: (address: string) => string | undefined
  /** what a validator is called here (validatorNames.ts); the full address is in `exact` */
  validators?: ValidatorLabels
  /** the account that signs */
  signer?: string
  /** current subnet registration burn, in grains of SILT */
  registrationBurn?: bigint
  /** a subnet's miner registration price and cap, read for this review (4.5.0 tier 1, F2) */
  neuronBurn?: { netuid: number; burn: bigint; maxBurn: bigint }
  /** when the next subnet registration can land, in words (rc11: one a day, network-wide) */
  registrationWhen?: string
  /** the order book's refundable offer deposit, in grains of SILT */
  offerDeposit?: bigint
  /** the order an update_offer changes, as it is now: without it the call isn't signed (WB-5) */
  offer?: Offer
  /** eras a validator waits to unstake (28 on mainnet) */
  bondingDuration?: number
  /** every digit of every amount and price, one click away; else as the wallet shows them */
  exact?: boolean
  /** a website chose the call: the title itself says which subnet (W7, TK-1) */
  fromSite?: boolean
}

/** Shown once in a review that names a validator: the name proves nothing (W7, 4.3.3). */
export const NAME_NOTE = "A validator's name is chosen by its owner."

export type Description = {
  /** one line, e.g. "Buy 120 ORCA at 0.05 SILT each, max 6 SILT" */
  title: string
  lines: [string, string][]
  /** consequences the user should read: locks, forfeits, permanence */
  notes: string[]
  /** most SILT this call can take from the account's free balance, fee not included */
  spendSilt: bigint
  /** false: the wallet doesn't understand this call and must not sign it */
  known: boolean
}

const MAX_NOMINATIONS = 16

const textOf = (value: unknown): string => {
  if (typeof value !== "string" || !value) throw new Error("Not an account")
  return value
}

const priceOf = (value: unknown): { n: number; d: number } => {
  const { n, d } = (value ?? {}) as { n: unknown; d: unknown }
  if (toBig(n) <= 0n || toBig(d) <= 0n) throw new Error("Not a price")
  return { n: Number(toBig(n)), d: Number(toBig(d)) }
}

const oneOf = <T extends string>(value: unknown, ...names: T[]): T => {
  const [name] = variant(value)
  if (!names.includes(name as T)) throw new Error(`Unknown choice ${name}`)
  return name as T
}

/** On the review of a call for people who run a node (4.5.0 tier 1). */
export const OPERATOR_NOTE =
  "This is for people running a validator or subnet. If you don't, cancel."

const U32 = 2n ** 32n
const U128 = 2n ** 128n

/** An endpoint's address as the chain stores it: an integer and 4 or 6. */
export function ipText(ip: unknown, ipType: unknown): string {
  const n = toBig(ip)
  const kind = Number(toBig(ipType))
  if (n < 0n) throw new Error("Not an address")
  if (kind === 4) {
    if (n >= U32) throw new Error("Not an IPv4 address")
    return [24n, 16n, 8n, 0n].map((s) => String((n >> s) & 255n)).join(".")
  }
  if (kind === 6) {
    if (n >= U128) throw new Error("Not an IPv6 address")
    const groups = Array.from({ length: 8 }, (_, i) =>
      ((n >> BigInt(112 - 16 * i)) & 0xffffn).toString(16)
    )
    // the longest run of two or more zero groups becomes "::"
    let best = [-1, 0]
    for (let i = 0; i < 8; ) {
      let j = i
      while (j < 8 && groups[j] === "0") j++
      if (j - i > best[1] && j - i > 1) best = [i, j - i]
      i = j > i ? j : i + 1
    }
    if (best[0] < 0) return groups.join(":")
    const [i, len] = best
    return `${groups.slice(0, i).join(":")}::${groups.slice(i + len).join(":")}`
  }
  throw new Error("Not an address type")
}

/** Who may publish a service (runtime dispatches.rs, W7 B-1). */
export const SERVICE_WHO =
  "Silt accepts this only if the hotkey is registered with a validator permit on the subnet, or is the subnet owner's hotkey and this account owns the subnet. Otherwise it is refused and the fee is still taken."

/** transfer_allow_death's note (4.5.0 spec, tier 1). */
export const CLOSING_NOTE =
  "This account can be closed: if less than the minimum balance is left after this, Silt closes the account and the rest is lost."

/** What offering to validate ends (W7 C-1): nominating stops; unstaking waits 28 rounds after. */
export const VALIDATE_ENDS =
  "If this account nominates, that stops. After being a validator, unstaking waits 28 daily reward rounds, even after you stop validating."

/** The identity fields in the order shown, the first being the name. */
const IDENTITY_FIELDS: Record<string, [string, string][]> = {
  set_identity: [
    ["name", "Name"],
    ["url", "Website"],
    ["github_repo", "GitHub"],
    ["image", "Image"],
    ["discord", "Discord"],
    ["description", "Description"],
    ["additional", "More"],
  ],
  set_subnet_identity: [
    ["subnet_name", "Name"],
    ["github_repo", "GitHub"],
    ["subnet_contact", "Contact"],
    ["subnet_url", "Website"],
    ["discord", "Discord"],
    ["description", "Description"],
    ["logo_url", "Logo"],
    ["additional", "More"],
  ],
}

/** A profile field from its exact bytes: UTF-8 only, else it isn't signed. */
export function identityText(bytes: `0x${string}` | undefined): string {
  if (bytes === undefined) throw new Error("The field's bytes aren't known")
  const raw = new Uint8Array((bytes.slice(2).match(/../g) ?? []).map((x) => parseInt(x, 16)))
  return new TextDecoder("utf-8", { fatal: true }).decode(raw)
}

/** A Null subnet's longest weights row (siltcli weights.py): more is refused, not cut short. */
const MAX_WEIGHT_ROWS = 2500

const MAX_SERVICE_URL = 256
/** A service url from its exact bytes: empty, or http(s) with nothing hidden or spaced. */
export function serviceUrl(bytes: `0x${string}` | undefined): string {
  if (bytes === undefined) throw new Error("The url's bytes aren't known")
  const raw = new Uint8Array((bytes.slice(2).match(/../g) ?? []).map((x) => parseInt(x, 16)))
  if (raw.length > MAX_SERVICE_URL) throw new Error("The url is too long")
  const url = new TextDecoder("utf-8", { fatal: true }).decode(raw)
  if (url === "") return url
  if (!/^https?:\/\/[^/?#]/i.test(url)) throw new Error("Not an http(s) url")
  if (/[\s\p{C}]/u.test(url)) throw new Error("The url has spaces or hidden characters")
  return url
}

/** a switch's new state: exactly true or false, nothing else */
const onOff = (value: unknown): boolean => {
  if (typeof value !== "boolean") throw new Error("Not on or off")
  return value
}

const variant = (v: unknown): [string, unknown] => {
  if (typeof v === "string") return [v, undefined]
  if (v && typeof v === "object") {
    const [k] = Object.keys(v)
    return [k, (v as Record<string, unknown>)[k]]
  }
  return [String(v), undefined]
}

/**
 * Describe a decoded call in plain words. Unknown calls come back with `known: false` and the
 * raw pallet, function and arguments, so the review can show them and refuse to sign.
 */
export function describeCall(call: DecodedCall, ctx: DescribeContext = {}): Description {
  // An argument that is missing, can't be read or isn't mentioned is never shown as 0 or left
  // out: the call isn't signed (audit SD-8).
  const unread = new Map(call.call_args.map((x) => [x.name, x.value]))
  const args = new Map(unread)
  const a = new Proxy({} as Record<string, unknown>, {
    get: (_, name) => {
      if (!args.has(String(name))) throw new Error(`The call has no ${String(name)}`)
      unread.delete(String(name))
      return args.get(String(name))
    },
  })
  try {
    const description = describeKnown(call, a, ctx)
    return unread.size ? unknown(call, ctx) : description
  } catch {
    return unknown(call, ctx)
  }
}

/** What a plain transfer sends and to whom, for the Activity list. `netuid`: alpha, not SILT. */
export type Transfer = { value: string; to: string; netuid?: number }

/** Undefined for every other call, and for one that can't be read. */
export function transferOf(call: DecodedCall): Transfer | undefined {
  const arg = (name: string) => call.call_args.find((x) => x.name === name)?.value
  try {
    switch (`${call.call_module}.${call.call_function}`) {
      case "Balances.transfer_keep_alive":
      case "Balances.transfer_allow_death":
        return { value: toBig(arg("value")).toString(), to: textOf(arg("dest")) }
      case "SubtensorModule.transfer_alpha":
        return {
          value: toBig(arg("amount")).toString(),
          to: textOf(arg("dest_coldkey")),
          netuid: Number(toBig(arg("netuid"))),
        }
    }
  } catch {}
  return undefined
}

function describeKnown(
  call: DecodedCall,
  a: Record<string, unknown>,
  ctx: DescribeContext
): Description {
  const sym = (n: unknown) => {
    const netuid = Number(toBig(n))
    return signingUnit(netuid, ctx.symbol?.(netuid))
  }
  // beside the number that the title or the first line gives (W7, TK-1)
  const ticker = (n: unknown) => {
    const netuid = Number(toBig(n))
    return ctx.symbol?.(netuid) ?? alphaUnit(netuid)
  }
  /** a limit: the least you get, or the most this can take ("up") */
  const num = (g: bigint, round?: "up") => (ctx.exact ? formatAmount(g, 9) : showAmount(g, round))
  const silt = (g: bigint, round?: "up") => `${num(g, round)} SILT`
  /** the very amount that is signed: "≈" where digits are left out, up if it leaves the account */
  const amt = (g: bigint, round: "up" | "down" = "up") =>
    ctx.exact ? formatAmount(g, 9) : showExact(g, round)
  // a limit is rounded to its worse side. Where that can't be told it is marked (W7, EX-2)
  const each = (p: { n: number; d: number }, round: "up" | "down" | "near") =>
    `${ctx.exact || round === "near" ? showPrice(p, round, ctx.exact) : formatPrice(p, round)} SILT`
  const who = (address: unknown) => {
    const s = textOf(address)
    const name = ctx.nameOf?.(s)
    return name ? `${name} (${s})` : s
  }
  let isNamed = false
  /** a validator the call names but doesn't pay */
  const validator = (address: unknown) => {
    const s = textOf(address)
    const label = ctx.exact || ctx.nameOf?.(s) ? undefined : ctx.validators?.[s]
    if (!label) return who(s)
    isNamed ||= label.hasName
    return label.text
  }
  /** a subnet by its number, with its ticker where the wallet knows one: "ORCA (SN2)" */
  const subnet = (n: unknown) => {
    const netuid = Number(toBig(n))
    const name = ctx.symbol?.(netuid)
    return name && name !== `SN${netuid}` ? `${name} (SN${netuid})` : `SN${netuid}`
  }
  const fn = `${call.call_module}.${call.call_function}`
  const d = (
    title: string,
    lines: [string, string][],
    notes: string[] = [],
    spendSilt = 0n
  ): Description => ({
    title,
    lines,
    notes: isNamed ? [...notes, NAME_NOTE] : notes,
    spendSilt,
    known: true,
  })

  switch (fn) {
    // ---- SILT ----
    case "Balances.transfer_keep_alive":
    case "Balances.transfer_allow_death": {
      const v = toBig(a.value)
      return d(
        `Send ${amt(v)} SILT to ${who(a.dest)}`,
        [
          ["Send", `${amt(v)} SILT`],
          ["To", who(a.dest)],
        ],
        // the 4.5.0 spec, tier 1: allow_death says the account can be closed
        call.call_function === "transfer_allow_death" ? [CLOSING_NOTE] : [],
        v
      )
    }
    case "Balances.transfer_all":
      return d(
        `Send all your SILT to ${who(a.dest)}`,
        [
          ["Send", a.keep_alive ? "all free SILT except the minimum balance" : "all free SILT"],
          ["To", who(a.dest)],
        ],
        ["This empties the account's free SILT."]
      )

    // ---- alpha ----
    case "SubtensorModule.transfer_alpha": {
      const v = toBig(a.amount)
      return d(`Send ${amt(v)} ${sym(a.netuid)} to ${who(a.dest_coldkey)}`, [
        ["Send", `${amt(v)} ${ticker(a.netuid)} from your unstaked balance`],
        ["To", who(a.dest_coldkey)],
      ])
    }
    case "SubtensorModule.transfer_stake": {
      // the wallet sends it only within one subnet; anything else is read as unknown
      if (toBig(a.origin_netuid) !== toBig(a.destination_netuid))
        throw new Error("A stake transfer between subnets")
      const v = toBig(a.alpha_amount)
      return d(
        `Send ${amt(v)} ${sym(a.origin_netuid)}, staked behind ${validator(a.hotkey)}, to ${who(a.destination_coldkey)}`,
        [
          ["Send", `${amt(v)} ${ticker(a.origin_netuid)}, staked`],
          ["Validator", validator(a.hotkey)],
          ["To", who(a.destination_coldkey)],
        ],
        [
          "It stays staked with this validator. The receiver owns it from then on and can unstake it.",
        ]
      )
    }
    case "SubtensorModule.move_stake": {
      // one subnet only: a move to another subnet would be a trade (4.5.0 spec, tier 1)
      if (toBig(a.origin_netuid) !== toBig(a.destination_netuid))
        throw new Error("A stake move between subnets")
      const v = toBig(a.alpha_amount)
      const from = validator(a.origin_hotkey)
      const to = validator(a.destination_hotkey)
      if (textOf(a.origin_hotkey) === textOf(a.destination_hotkey))
        throw new Error("A move to the same validator")
      return d(
        `Move ${amt(v)} ${sym(a.origin_netuid)} of stake from ${from} to ${to}`,
        [
          ["Move", `${amt(v)} ${ticker(a.origin_netuid)}, staked`],
          ["From validator", from],
          ["To validator", to],
        ],
        ["The stake stays yours and on this subnet. Only the validator it's behind changes."]
      )
    }
    case "SubtensorModule.stake_alpha": {
      const v = toBig(a.amount)
      return d(`Stake ${amt(v)} ${sym(a.netuid)} to validator ${validator(a.hotkey)}`, [
        ["Stake", `${amt(v)} ${ticker(a.netuid)}`],
        ["Validator", validator(a.hotkey)],
      ])
    }
    case "SubtensorModule.unstake_alpha": {
      const v = toBig(a.amount)
      return d(`Unstake ${amt(v, "down")} ${sym(a.netuid)} from validator ${validator(a.hotkey)}`, [
        ["Unstake", `${amt(v, "down")} ${ticker(a.netuid)}, back to your unstaked balance`],
        ["Validator", validator(a.hotkey)],
      ])
    }
    case "SubtensorModule.register_network": {
      const burn = ctx.registrationBurn
      // the call itself names no price, so one that can't be read is never signed blind (WB-9)
      if (burn === undefined) throw new Error("The registration price isn't known")
      return d(
        "Register a new subnet",
        [
          ["Owner hotkey", who(a.hotkey)],
          ["Burn", `${silt(burn, "up")} (current price)`],
          ...(ctx.registrationWhen
            ? [["Next one allowed", ctx.registrationWhen] as [string, string]]
            : []),
        ],
        [
          "The registration burn is destroyed. It is not refunded. Subnets are permanent.",
          "The chain takes the price at the moment it registers. Too early, or if someone else registers first, it fails and only the fee is taken.",
        ],
        burn
      )
    }

    // ---- registering on a subnet (4.5.0 tier 1, batch F2; W7 option (c)) ----
    case "SubtensorModule.burned_register": {
      const net = subnet(a.netuid)
      const price = ctx.neuronBurn
      // the call names no price, so one that wasn't read for this very subnet is never signed
      if (!price || BigInt(price.netuid) !== toBig(a.netuid))
        throw new Error("The registration price isn't known")
      const cap = price.maxBurn > price.burn ? price.maxBurn : price.burn
      return d(
        `Register hotkey ${who(a.hotkey)} on ${net}`,
        [
          ["Subnet", net],
          ["Hotkey", who(a.hotkey)],
          ["Burn", `${silt(price.burn, "up")} (current price)`],
          ["Could rise to", silt(cap, "up")],
        ],
        [
          "The burn is destroyed. It is not refunded.",
          `Silt may charge up to ${silt(cap, "up")} if the price rises before this lands. The subnet owner can change this cap.`,
          "If the subnet is full, this pushes out the lowest-earning miner that isn't protected, and yours can be pushed out the same way once its protection ends.",
          "If the subnet isn't taking registrations, Silt refuses it and the fee is still taken.",
        ],
        price.burn
      )
    }

    // ---- account switches and key changes (4.5.0 tier 1, batch A) ----
    case "SubtensorModule.set_reject_staking_hotkey_growth": {
      const on = onOff(a.enabled)
      return d(
        on
          ? "Refuse stake others send you behind new validators"
          : "Accept stake others send you behind new validators",
        [
          ["Setting", "Refuse stake others send you behind new validators"],
          ["Changes to", on ? "On" : "Off"],
        ],
        [
          "Other accounts can still send you stake behind validators you already stake with.",
          "This changes a setting of this account on Silt. Nothing moves now.",
        ]
      )
    }
    case "SubtensorModule.set_reject_locked_alpha": {
      const on = onOff(a.enabled)
      return d(
        on ? "Refuse locked subnet tokens sent to you" : "Accept locked subnet tokens sent to you",
        [
          ["Setting", "Refuse locked subnet tokens sent to you"],
          ["Changes to", on ? "On (Silt's default)" : "Off"],
        ],
        [
          "Locked subnet tokens can't be unstaked until their lock ends. Silt refuses them unless you turn this off.",
          "This changes a setting of this account on Silt. Nothing moves now.",
        ]
      )
    }
    case "SubtensorModule.clear_coldkey_swap_announcement":
      return d(
        "Cancel your pending key change",
        [["Key change", "Cancelled"]],
        [
          "This account stays with its current key. You can announce a key change again later.",
          "The chain only allows this once the waiting time after the announcement has passed. Nothing moves.",
        ]
      )
    // dispute_coldkey_swap has no screen: it freezes the account for good once Silt has no
    // Root, so the wallet never signs it (W7 DISPUTE-1)
    case "SubtensorModule.release_own_coldkey_swap_destination_reservation":
      return d(
        "Release this account from another account's key change",
        [["Reserved as a key change target", "Released"]],
        [
          "Another account announced a key change to this account, which reserves it. This drops the reservation; their announcement may still stand.",
          "Nothing moves.",
        ]
      )

    // ---- publishing a node's endpoints (4.5.0 tier 1, batch B; operator calls) ----
    case "SubtensorModule.serve_axon":
    case "SubtensorModule.serve_axon_tls": {
      const tls = call.call_function === "serve_axon_tls"
      if (toBig(a.placeholder1) !== 0n || toBig(a.placeholder2) !== 0n)
        throw new Error("Unused fields must be 0")
      const net = subnet(a.netuid)
      const ip = ipText(a.ip, a.ip_type)
      const port = Number(toBig(a.port))
      const protocol = Number(toBig(a.protocol))
      const version = Number(toBig(a.version))
      const where = Number(toBig(a.ip_type)) === 6 ? `[${ip}]:${port}` : `${ip}:${port}`
      const signer = "This account signs as the hotkey. It must be registered on the subnet."
      if (!tls && toBig(a.ip) === 0n && port === 1)
        return d(
          `Stop publishing your axon on ${net}`,
          [
            ["Subnet", net],
            ["Axon", "Cleared (address 0, port 1)"],
          ],
          [OPERATOR_NOTE, "Validators stop sending requests to your old address.", signer]
        )
      const lines: [string, string][] = [
        ["Subnet", net],
        ["Address", where],
        ["Protocol", `${protocol} (its meaning is set by the subnet)`],
        ["Software version", String(version)],
      ]
      if (tls) {
        void a.certificate // marked read: it is shown from its exact bytes below
        const cert = call.exact_bytes?.certificate
        if (!cert || cert.length < 4) throw new Error("The certificate's bytes aren't known")
        const len = (cert.length - 2) / 2
        lines.push(
          ["Certificate", `${len} bytes, algorithm byte ${cert.slice(0, 4)}`],
          ["Certificate bytes", cert]
        )
      }
      return d(`Publish your axon${tls ? " with TLS" : ""} at ${where} on ${net}`, lines, [
        OPERATOR_NOTE,
        signer,
        "Anyone can read this address on Silt.",
      ])
    }
    case "SubtensorModule.serve_prometheus": {
      const net = subnet(a.netuid)
      const ip = ipText(a.ip, a.ip_type)
      const port = Number(toBig(a.port))
      const where = Number(toBig(a.ip_type)) === 6 ? `[${ip}]:${port}` : `${ip}:${port}`
      return d(
        `Publish your metrics address ${where} on ${net}`,
        [
          ["Subnet", net],
          ["Prometheus address", where],
          ["Software version", String(Number(toBig(a.version)))],
        ],
        [
          OPERATOR_NOTE,
          "This account signs as the hotkey. It must be registered on the subnet.",
          "Anyone can read this address on Silt.",
        ]
      )
    }
    case "SubtensorModule.set_service": {
      const net = subnet(a.netuid)
      void a.url // marked read: it is shown from its exact bytes
      const url = serviceUrl(call.exact_bytes?.url)
      const hotkey = who(a.hotkey)
      return url
        ? d(
            `Publish a service for ${hotkey} on ${net}`,
            [
              ["Subnet", net],
              ["Hotkey", hotkey],
              ["Service url", showText(url)],
              ["Length", `${new TextEncoder().encode(url).length} bytes`],
            ],
            [
              OPERATOR_NOTE,
              SERVICE_WHO,
              "Silt stores the url only. What it points to is up to whoever runs that site.",
            ]
          )
        : d(
            `Remove the service for ${hotkey} on ${net}`,
            [
              ["Subnet", net],
              ["Hotkey", hotkey],
              ["Service url", "Removed"],
            ],
            [OPERATOR_NOTE, SERVICE_WHO]
          )
    }

    // ---- identities (4.5.0 tier 1, batch D): every field from its exact bytes ----
    case "SubtensorModule.set_identity":
    case "SubtensorModule.set_subnet_identity": {
      const subnetOne = call.call_function === "set_subnet_identity"
      const net = subnetOne ? subnet(a.netuid) : undefined
      const fields = IDENTITY_FIELDS[call.call_function]
      const lines: [string, string][] = net ? [["Subnet", net]] : []
      let shown = ""
      for (const [arg, label] of fields) {
        void a[arg] // marked read: it is shown from its exact bytes
        const text = identityText(call.exact_bytes?.[arg])
        const bytes = new TextEncoder().encode(text).length
        if (arg === fields[0][0]) shown = text
        lines.push([label, text ? `${showText(text)} (${bytes} bytes)` : "Empty: clears it"])
      }
      if (!shown) throw new Error("No name")
      return d(
        subnetOne
          ? `Set the public profile of ${net} to "${showText(shown)}"`
          : `Set this account's public profile to "${showText(shown)}"`,
        lines,
        [
          ...(subnetOne
            ? [
                "Only the subnet's owner can do this, or Silt refuses it and the fee is still taken.",
              ]
            : []),
          "Everything here is public and stays in Silt's history. Setting it again replaces the whole profile: an empty field clears what was there.",
        ]
      )
    }

    // ---- validating, starting a subnet, linking a hotkey, weights (4.5.0 tier 1, batch C) ----
    // ---- channel commitments (4.5.0 tier 1, batch F1): the data from its exact bytes ----
    case "Commitments.set_commitment_to": {
      const net = subnet(a.netuid)
      const max = toBig(a.max_burn)
      void a.info // marked read: it is shown from its exact bytes
      const raw = call.exact_bytes?.info
      const lines: [string, string][] = [
        ["Subnet", net],
        ["Mechanism", String(toBig(a.mecid))],
        ["Channel", String(toBig(a.channel))],
        ["Hotkey", who(a.hotkey)],
      ]
      if (raw === undefined) {
        // cleared only if the call really holds no data, else it wasn't read
        if ((a.info as { fields?: unknown[] })?.fields?.length !== 0)
          throw new Error("The commitment's data isn't known")
        lines.push(["Data", "None: clears this channel"])
      } else {
        const n = (raw.length - 2) / 2
        let text: string | undefined
        try {
          text = identityText(raw)
        } catch {
          text = undefined
        }
        lines.push(
          text === undefined
            ? ["Data (bytes)", `${raw} (${n} bytes)`]
            : ["Data (text)", `"${showText(text)}" (${n} bytes)`]
        )
      }
      lines.push(["Burn, at most", silt(max)])
      return d(
        raw === undefined
          ? `Clear the commitment of hotkey ${who(a.hotkey)} on ${net}`
          : `Publish a commitment for hotkey ${who(a.hotkey)} on ${net}`,
        lines,
        [
          OPERATOR_NOTE,
          "Everything here is public and stays in Silt's history. It replaces what this channel held.",
          max > 0n
            ? `If this channel has a burn, Silt takes its price when this lands, at most ${silt(max)}, and destroys it. Above that, Silt refuses it and the fee is still taken.`
            : "If this channel has a burn, Silt refuses this and the fee is still taken.",
          "Only the account that owns the hotkey can do this, and only while it is registered on the subnet.",
        ],
        max
      )
    }
    case "SubtensorModule.start_call": {
      const net = subnet(a.netuid)
      return d(
        `Start subnet ${net}`,
        [["Subnet", net]],
        [
          OPERATOR_NOTE,
          "Only the subnet's owner can do this, once, after the waiting time since it was registered. Its token becomes tradable and it starts earning.",
          "Too early, or from an account that doesn't own the subnet, Silt refuses it and the fee is still taken.",
        ]
      )
    }
    case "SubtensorModule.try_associate_hotkey":
      return d(
        `Link hotkey ${who(a.hotkey)} to this account`,
        [["Hotkey", who(a.hotkey)]],
        [
          "Silt records this account as the hotkey's owner. Nothing is staked or registered.",
          "If the hotkey already belongs to another account, nothing changes, and the fee is still taken.",
        ]
      )
    case "SubtensorModule.set_mechanism_weights": {
      const net = subnet(a.netuid)
      const uids = a.dests
      const weights = a.weights
      if (!Array.isArray(uids) || !Array.isArray(weights) || uids.length !== weights.length)
        throw new Error("Weights don't match the miners")
      if (!uids.length) throw new Error("No weights")
      if (uids.length > MAX_WEIGHT_ROWS) throw new Error("Too many weights to show")
      const ids = uids.map((u) => Number(toBig(u)))
      const ws = weights.map((w) => toBig(w))
      if (new Set(ids).size !== ids.length) throw new Error("A miner is named twice")
      const total = ws.reduce((x, y) => x + y, 0n)
      const share = (w: bigint) =>
        total === 0n ? "0%" : `${(Number((w * 1_000_000n) / total) / 10_000).toFixed(2)}%`
      const mecid = Number(toBig(a.mecid))
      return d(
        `Set weights for ${ids.length} miner${ids.length === 1 ? "" : "s"} on ${net}`,
        [
          ["Subnet", net],
          ["Mechanism", String(mecid)],
          ["Version key", String(toBig(a.version_key))],
          ...ids.map((u, i) => [`UID ${u}`, `${ws[i]} (${share(ws[i])})`] as [string, string]),
        ],
        [
          OPERATOR_NOTE,
          "This account signs as the hotkey. It needs a validator permit on the subnet, or Silt refuses it and the fee is still taken.",
          "Weights decide how the subnet's rewards are shared among its miners.",
        ]
      )
    }

    // ---- order book ----
    case "OrderBook.place_offer": {
      const side = oneOf(a.side, "Buy", "Sell")
      const onLimit = oneOf(a.on_limit, "Cancel", "Rest")
      const amount = toBig(a.amount)
      const price = priceOf(a.price)
      const stakeTo = a.stake_to
      const fromHotkey = a.from_hotkey
      // The chain refuses this (ArgumentNotForSide) and keeps the fee.
      if (side === "Buy" ? fromHotkey : stakeTo) throw new Error("Not for this side")
      const rate = each(price, side === "Buy" ? "up" : "down")
      const unit = ticker(a.netuid)
      const named = ctx.fromSite ? sym(a.netuid) : unit
      // the owner chose the ticker, so the number stands by it here, once (W7, TK-1)
      const subnet: [string, string] = ["Subnet", sym(a.netuid)]
      const deposit = ctx.offerDeposit ?? 0n
      // Past the limit price the rest always stays on the book, whatever `on_limit` says: "Cancel"
      // only counts when one order meets more offers than the chain takes at once.
      const rest = `Anything not filled at once waits on the book as an open order at this price until it fills or you cancel it${deposit ? `, with a refundable ${silt(deposit, "up")} deposit` : ""}. ${
        onLimit === "Cancel"
          ? "If it meets more offers than the chain takes at once, the rest is refunded instead."
          : "If it still matches offers after the most the chain takes at once, the rest is refunded instead."
      }`
      if (side === "Buy") {
        const alpha = (amount * BigInt(price.d)) / BigInt(price.n)
        return d(
          `Buy ${num(alpha)} ${named} at ${rate} each, max ${silt(amount, "up")}`,
          [
            subnet,
            ["Buy", `at least ${num(alpha)} ${unit} if it all fills`],
            ["Limit price", `${rate} or better`],
            ["Spend at most", silt(amount, "up")],
            [
              "Bought tokens go to",
              stakeTo
                ? `your stake with ${validator(stakeTo)}`
                : "your unstaked balance, or your auto-stake validator if you set one",
            ],
          ],
          [rest],
          amount + deposit
        )
      }
      const silted = (amount * BigInt(price.n)) / BigInt(price.d)
      return d(
        `Sell ${amt(amount)} ${named} at ${rate} each or better`,
        [
          subnet,
          ["Sell", `${amt(amount)} ${unit}`],
          ["Limit price", `${rate} or better`],
          ["Receive", `at least ${silt(silted)} if it all fills`],
          [
            "Tokens come from",
            fromHotkey ? `your stake with ${validator(fromHotkey)}` : "your unstaked balance",
          ],
        ],
        [rest],
        deposit
      )
    }
    case "OrderBook.update_offer": {
      const amount = toBig(a.new_amount)
      const newPrice = a.new_price
      if (amount === 0n)
        return d(
          `Cancel order #${toBig(a.offer_id)}`,
          [["Order", `#${toBig(a.offer_id)}`]],
          ["What is left of the order and its deposit come back to you."]
        )
      // The call says neither the side, nor the subnet, nor what the order was. It can trade at
      // once at its new price, so it is described from the order itself or not at all (WB-5).
      const id = toBig(a.offer_id)
      const was = ctx.offer
      if (!was || was.id !== id) throw new Error("The order it changes can't be read")
      const buy = oneOf(was.side, "Buy", "Sell") === "Buy"
      const price = priceOf(newPrice)
      const round = buy ? "up" : "down"
      const token = ticker(was.netuid)
      const unit = buy ? "SILT" : token
      const terms = (amount: bigint, p: { n: number; d: number }) =>
        `${amt(amount)} ${unit} at ${each(p, round)} each`
      const gets = buy
        ? (amount * BigInt(price.d)) / BigInt(price.n)
        : (amount * BigInt(price.n)) / BigInt(price.d)
      const more = amount - was.amount
      return d(
        `Change order #${id}: ${buy ? `buy ${sym(was.netuid)} with ${amt(amount)} SILT` : `sell ${amt(amount)} ${sym(was.netuid)}`} at ${each(price, round)} each or better`,
        [
          ["Order", `#${id}, ${buy ? "a buy" : "a sell"}`],
          ["Subnet", sym(was.netuid)],
          ["Now", terms(was.amount, priceOf(was.price))],
          ["Changed to", terms(amount, price)],
          [
            buy ? "Buy" : "Receive",
            `at least ${num(gets)} ${buy ? token : "SILT"} if it all fills`,
          ],
          ...(more > 0n
            ? [["Added from your balance", `${num(more, "up")} ${unit}`] as [string, string]]
            : more < 0n
              ? [["Back to your balance", `${num(-more)} ${unit}`] as [string, string]]
              : []),
        ],
        [
          "It can trade at once at the new price, like a new order.",
          "The new amount replaces what is left of the order. If some of it trades before this goes through, that much more is taken from your balance.",
          "A new price or a larger amount loses the order's place in the queue.",
        ],
        buy && more > 0n ? more : 0n
      )
    }
    case "OrderBook.cancel_offer":
      return d(
        `Cancel order #${toBig(a.offer_id)}`,
        [["Order", `#${toBig(a.offer_id)}`]],
        ["What is left of the order and its deposit come back to you."]
      )

    // ---- staking (NPoS) ----
    case "Staking.bond": {
      const v = toBig(a.value)
      return d(
        `Stake ${amt(v)} SILT`,
        [
          ["Stake", `${amt(v)} SILT`],
          ["Rewards go to", payeeText(a.payee, who)],
        ],
        [
          "Staked SILT stays in your account but can't be spent until you unstake. People who stake behind validators are never slashed and can unstake at once.",
        ],
        v
      )
    }
    case "Staking.bond_extra": {
      const v = toBig(a.max_additional)
      return d(`Add ${amt(v)} SILT to your stake`, [["Add to stake", `${amt(v)} SILT`]], [], v)
    }
    case "Staking.unbond": {
      const v = toBig(a.value)
      return d(
        `Unstake ${amt(v, "down")} SILT`,
        [["Unstake", `${amt(v, "down")} SILT`]],
        [
          `If you stake behind validators, your SILT is free at once. A validator, or an account that validated in the last ${ctx.bondingDuration ?? 28} daily reward rounds, waits ${ctx.bondingDuration ?? 28} rounds.`,
          "Unstaking during a daily reward round gives up that round's reward on the part unstaked.",
        ]
      )
    }
    case "Staking.withdraw_unbonded":
      // Only a limit on the chain's own work; nothing the user decides.
      toBig(a.num_slashing_spans)
      return d("Withdraw unstaked SILT that has finished waiting", [
        ["Withdraw", "every unlocking chunk that is due"],
      ])
    case "Staking.rebond": {
      const v = toBig(a.value)
      return d(`Stake ${amt(v, "down")} SILT again from SILT still unlocking`, [
        ["Stake again", `${amt(v, "down")} SILT`],
      ])
    }
    case "Staking.nominate": {
      const targets = (a.targets as unknown[]).map((t) => {
        const [k, v] = variant(t)
        return v === undefined ? k : `${k === "Id" ? "" : `${k}: `}${String(v)}`
      })
      const notes = [
        "Rewards are paid for each daily reward round (24 hours) through the validators you stake behind.",
      ]
      if (targets.length > MAX_NOMINATIONS)
        notes.push(`The chain allows at most ${MAX_NOMINATIONS} validators; this will fail.`)
      return d(
        `Stake behind ${targets.length} validator${targets.length === 1 ? "" : "s"}`,
        targets.map(
          (t, i) =>
            [i ? "" : targets.length > 1 ? "Validators" : "Validator", validator(t)] as [
              string,
              string,
            ]
        ),
        notes
      )
    }
    case "Utility.batch_all":
      return describeBatch(a.calls, ctx) ?? unknown(call, ctx)
    case "Staking.chill":
      return d("Stop staking behind validators (or validating)", [
        ["Your SILT", "stays staked until you unstake it"],
      ])
    case "Staking.set_payee":
      return d(`Send staking rewards to ${payeeText(a.payee, who)}`, [
        ["Rewards go to", payeeText(a.payee, who)],
      ])
    case "Staking.payout_stakers":
    case "Staking.payout_stakers_by_page":
      return d(
        `Pay out daily reward round ${toBig(a.era)} for validator ${validator(a.validator_stash)}`,
        [
          ["Validator", validator(a.validator_stash)],
          ["Daily reward round", String(toBig(a.era))],
          ...(fn === "Staking.payout_stakers_by_page"
            ? [["Page", String(toBig(a.page))] as [string, string]]
            : []),
        ],
        [
          "Anyone may trigger a payout. The rewards go to the validator and the accounts that stake behind it.",
        ]
      )
    case "Staking.validate": {
      const prefs = a.prefs as { commission?: unknown; blocked?: boolean }
      if (typeof prefs?.blocked !== "boolean") throw new Error("Unreadable preferences")
      // Perbill: 1,000,000,000 is 100%
      if (toBig(prefs?.commission) > 1_000_000_000n) throw new Error("Commission over 100%")
      const pct = Number(toBig(prefs?.commission)) / 10_000_000
      return d(
        `Offer to validate with ${pct}% commission`,
        [
          ["Commission", `${pct}%`],
          ["New stakers", prefs?.blocked ? "blocked" : "open"],
        ],
        [
          // a site's request carries the operator warning, and what validating ends (W7 C-1)
          ...(ctx.fromSite ? [OPERATOR_NOTE, VALIDATE_ENDS] : []),
          `A validator's own stake can be slashed, and it waits ${ctx.bondingDuration ?? 28} daily reward rounds to unstake. Validators need a running node and session keys.`,
        ]
      )
    }
  }

  return unknown(call, ctx)
}

const unknown = (call: DecodedCall, ctx: DescribeContext = {}): Description => ({
  title: `${call.call_module}.${call.call_function} (not recognised)`,
  lines: call.call_args.map((x) => [x.name, ctx.exact ? jsonOf(x.value) : short(x.value)]),
  notes: ["Silt Wallet doesn't know this call, so it won't sign it."],
  spendSilt: 0n,
  known: false,
})

const isDecoded = (v: unknown): v is DecodedCall =>
  !!v && typeof v === "object" && "call_module" in v && "call_function" in v

/**
 * Characters that are invisible or reorder text: controls, soft hyphen, bidi marks and isolates,
 * zero-width characters, fillers, variation selectors and the tag block. The same ranges as Silt
 * Console's showText (siltapp portal/lib/tree.mjs HIDDEN). W7 W45-5.
 */
const HIDDEN =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: it finds exactly these characters
  // biome-ignore lint/suspicious/noMisleadingCharacterClass: each is matched on its own, on purpose
  /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb\u{e0000}-\u{e007f}\u{e0100}-\u{e01ef}]/gu

/** Text with every hidden character written as a visible \u{…} escape. */
export const showText = (text: string) =>
  text.replace(
    HIDDEN,
    (c) => `\\u{${(c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}}`
  )

/** On the review of every developer call (4.5.0, testnet only). */
export const DEVELOPER_NOTE =
  "A developer call: Silt Wallet has no screen of its own for it. It signs exactly the values shown here, as Silt Wallet read them from the transaction."

/**
 * A developer call (4.5.0, testnet only; the background allowed it by siltAdvanced.ts). A call
 * with a screen of its own gets that screen. Any other is shown argument by argument, every
 * value in full, from the wallet's own decoding of the bytes it signs, never the page's text. A
 * plain batch shows each of its calls the same way, one level deep: a call inside it that holds
 * calls is not described, so not signed.
 */
export function describeDeveloperCall(
  call: DecodedCall,
  ctx: DescribeContext = {},
  depth = 0
): Description {
  const fn = `${call.call_module}.${call.call_function}`
  if (fn === "Utility.batch" || fn === "Utility.batch_all") {
    const calls = call.call_args.length === 1 ? call.call_args[0].value : undefined
    if (depth > 0 || !Array.isArray(calls) || !calls.length || !calls.every(isDecoded))
      return unknown(call, ctx)
    const steps = calls.map((c) => describeDeveloperCall(c, ctx, depth + 1))
    if (steps.some((s) => !s.known)) return unknown(call, ctx)
    return {
      title: `Developer batch of ${steps.length} calls`,
      lines: steps.flatMap((s, i) => [[`Step ${i + 1}`, s.title] as [string, string], ...s.lines]),
      notes: [
        fn === "Utility.batch_all"
          ? "One signature covers every step. If one fails, none of them happen."
          : "One signature covers every step. If one fails, the steps before it stay done and the rest don't happen.",
        DEVELOPER_NOTE,
        ...new Set(steps.flatMap((s) => s.notes).filter((n) => n !== DEVELOPER_NOTE)),
      ],
      spendSilt: steps.reduce((sum, s) => sum + s.spendSilt, 0n),
      known: true,
    }
  }
  const own = describeCall(call, ctx)
  if (own.known) return { ...own, notes: [DEVELOPER_NOTE, ...own.notes] }
  const holdsCall = call.call_args.some(
    (a) => isDecoded(a.value) || (Array.isArray(a.value) && a.value.some(isDecoded))
  )
  if (holdsCall) return unknown(call, ctx)
  return {
    title: showText(`Developer call: ${fn}`),
    lines: call.call_args.map((x) => [
      showText(`${x.name} (${x.type})`),
      showText(jsonOf(x.value)),
    ]),
    notes: [
      DEVELOPER_NOTE,
      "Silt Wallet can't add up what this call takes from your balance: read the values.",
    ],
    spendSilt: 0n,
    known: true,
  }
}

/**
 * Most payouts in one transaction. The chain counts each at its largest size, of the 1,625 ms a
 * transaction may use: about 271 ms on spec 504, about 591 ms on 506, where three never fit
 * (audits PB-M1, WB-4). Two fit on both, and on the launch runtime (spec 507), where three are
 * refused too. Two is at the edge: never raise it, and rerun rehearsal/limits436.ts on the new
 * runtime before a release whenever payout weight or block limits change.
 */
export const MAX_PAYOUTS = 2
const PAYOUT = /^Staking\.payout_stakers(_by_page)?$/

/**
 * The only batches Silt Wallet signs (one signature instead of two; W7 reviews this function):
 *   bond, then nominate          stake
 *   chill, then unbond           unstake everything
 *   2 payouts                    pay out rewards
 * Anything else, in any other order or with any other call inside, returns undefined and is
 * refused. No batch may hold another batch. Every inner call is described in full by
 * describeCall, and nothing from it is dropped, so the review shows each step.
 * `batch_all` is all or nothing on chain: if one step fails, none of them happen.
 */
function describeBatch(calls: unknown, ctx: DescribeContext): Description | undefined {
  if (!Array.isArray(calls)) return undefined
  const inner = calls as DecodedCall[]
  const names = inner.map((c) => `${c?.call_module}.${c?.call_function}`)
  const shape = names.join(" ")
  const payouts =
    names.length >= 2 && names.length <= MAX_PAYOUTS && names.every((n) => PAYOUT.test(n))
  if (
    shape !== "Staking.bond Staking.nominate" &&
    shape !== "Staking.chill Staking.unbond" &&
    !payouts
  )
    return undefined
  const steps = inner.map((c) => describeCall(c, ctx))
  if (steps.some((s) => !s.known)) return undefined
  return {
    title: payouts
      ? `Pay out ${steps.length} staking rewards`
      : `${steps[0].title}, then ${steps[1].title[0].toLowerCase()}${steps[1].title.slice(1)}`,
    lines: steps.flatMap((s, i) => [[`Step ${i + 1}`, s.title] as [string, string], ...s.lines]),
    notes: [
      "One signature covers every step. If one fails, none of them happen.",
      ...new Set(steps.flatMap((s) => s.notes)),
    ],
    spendSilt: steps.reduce((sum, s) => sum + s.spendSilt, 0n),
    known: true,
  }
}

function payeeText(payee: unknown, who: (a: unknown) => string) {
  const [k, v] = variant(payee)
  if (k === "Staked") return "your stake"
  if (k === "Stash") return "this account, as free SILT"
  if (k === "Account") return who(v)
  if (k === "None") return "nobody (rewards are not paid)"
  return k
}

const jsonOf = (v: unknown) =>
  JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)) ?? ""
const short = (v: unknown) => {
  const s = jsonOf(v)
  return s.length > 120 ? `${s.slice(0, 117)}…` : s
}
