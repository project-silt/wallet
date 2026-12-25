// SPDX-License-Identifier: GPL-3.0-or-later
// The address rules (ADDRESS-RULE-DEC17.md): a pasted silt_ converted to its 5… account, a known
// 5… marked, an unknown 5… stopped until confirmed, other networks blocked, a silt_ typo named.
import { describe, expect, test } from "vitest"
import type { SiltClient } from "./client"
import type { DecodedCall } from "./describe"
import { nodeCore } from "./fixtures/runtime"
import {
  ADDRESS_TEXT,
  AddressError,
  assertRecipientsCleared,
  assertSiltAddresses,
  CALL_DEST_ARGS,
  chainKnows,
  classifyInput,
  DEST_ARGS,
  destinationsOf,
  ownAccounts,
  type RecipientCore,
  ss58Prefix,
  standings,
} from "./recipients"

const core = nodeCore() as unknown as RecipientCore
const ALICE = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
const BOB = "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty"
const CHARLIE = "5FLSigC9HGRKVhB9FiEo4Y3koPsNmBmLJbpXg2mp1hXcS59Y"
// Alice on Polkadot (prefix 0) and Kusama (prefix 2): the same key, another network's format.
const POLKADOT = "15oF4uVJwmo4TdGW7VfQxNLavjCXviqxT9S1MgbjMNHr6Sp5"
const KUSAMA = "HNZata7iMYWmk5RvZRTiAsSDhV8366zq2YGb3tLH5Upf74F"
// silt/npos sdk vector (receiving.rs): a rotating ML-DSA-65 descriptor
const SILT =
  "silt_AgQHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHR47Q4qOeF2M"

const code = (f: () => unknown) => {
  try {
    f()
  } catch (e) {
    return e instanceof AddressError ? e.code : `other: ${(e as Error).message}`
  }
  return "ok"
}

describe("classifyInput", () => {
  test("case 1: a pasted silt_ address is converted to the account it names", () => {
    const r = classifyInput(core, ` ${SILT} `)
    expect(r.converted).toBe(true)
    expect(r.account).toMatch(/^5/)
  })

  test("case 5: a silt_ address with wrong check digits gets the typo message", () => {
    const bad = `${SILT.slice(0, 30)}${SILT[30] === "A" ? "B" : "A"}${SILT.slice(31)}`
    expect(code(() => classifyInput(core, bad))).toBe("typo")
    expect(code(() => classifyInput(core, SILT.slice(0, -1)))).toBe("typo")
    expect(code(() => classifyInput(core, SILT.replace("silt_", "SILT_")))).toBe("typo")
    expect(() => classifyInput(core, bad)).toThrow(ADDRESS_TEXT.typo)
  })

  test("a Silt 5… address (prefix 42) is accepted as typed", () => {
    expect(classifyInput(core, ALICE)).toEqual({ account: ALICE })
    expect(ss58Prefix(ALICE)).toBe(42)
  })

  test("case 4: Bittensor and other networks' formats are blocked, never converted", () => {
    expect(() => classifyInput(core, SILT.replace("silt_", "tao_"))).toThrow(ADDRESS_TEXT.bittensor)
    expect(code(() => classifyInput(core, "bth1_abc"))).toBe("bittensor")
    expect(ss58Prefix(POLKADOT)).toBe(0)
    expect(ss58Prefix(KUSAMA)).toBe(2)
    expect(code(() => classifyInput(core, POLKADOT))).toBe("other-network")
    expect(code(() => classifyInput(core, KUSAMA))).toBe("other-network")
    expect(code(() => classifyInput(core, `0x${"ab".repeat(20)}`))).toBe("other-network")
    expect(code(() => classifyInput(core, `0x${"ab".repeat(32)}`))).toBe("other-network")
    expect(code(() => classifyInput(core, "ab".repeat(32)))).toBe("other-network")
    expect(code(() => classifyInput(core, "cosmos_1abc"))).toBe("other-network")
  })

  test("anything else is not a Silt address", () => {
    expect(code(() => classifyInput(core, ""))).toBe("empty")
    expect(code(() => classifyInput(core, "5Grw vaEF"))).toBe("spaces")
    expect(code(() => classifyInput(core, `${ALICE.slice(0, -1)}X`))).toBe("not-silt")
    expect(code(() => classifyInput(core, "hello"))).toBe("not-silt")
  })
})

const call = (
  call_module: string,
  call_function: string,
  args: Record<string, unknown>
): DecodedCall => ({
  call_module,
  call_function,
  call_args: Object.entries(args).map(([name, value]) => ({ name, type: "", value })),
})

describe("destinationsOf", () => {
  test("transfers, alpha sends and reward payees", () => {
    expect(
      destinationsOf(call("Balances", "transfer_keep_alive", { dest: ALICE, value: 1 }))
    ).toEqual([ALICE])
    expect(
      destinationsOf(call("Balances", "transfer_all", { dest: { Id: BOB }, keep_alive: true }))
    ).toEqual([BOB])
    expect(
      destinationsOf(
        call("SubtensorModule", "transfer_alpha", { dest_coldkey: ALICE, netuid: 1, amount: 1 })
      )
    ).toEqual([ALICE])
    expect(
      destinationsOf(
        call("SubtensorModule", "transfer_stake", { destination_coldkey: BOB, hotkey: CHARLIE })
      )
    ).toEqual([BOB])
    expect(destinationsOf(call("Staking", "set_payee", { payee: { Account: CHARLIE } }))).toEqual([
      CHARLIE,
    ])
    expect(destinationsOf(call("Staking", "bond", { value: 1, payee: { Account: BOB } }))).toEqual([
      BOB,
    ])
    expect(destinationsOf(call("Staking", "bond", { value: 1, payee: "Staked" }))).toEqual([])
    expect(destinationsOf(call("Staking", "nominate", { targets: [ALICE] }))).toEqual([])
  })

  test("calls nested in batch, proxy and multisig wrappers", () => {
    const inner = call("Balances", "transfer_allow_death", { dest: ALICE, value: 1 })
    const batch = call("Utility", "batch_all", {
      calls: [inner, call("Staking", "set_payee", { payee: { Account: BOB } })],
    })
    const proxied = call("Proxy", "proxy", { real: CHARLIE, force_proxy_type: null, call: batch })
    const multisig = call("Multisig", "as_multi", { threshold: 2, call: proxied })
    expect(destinationsOf(multisig)).toEqual([ALICE, BOB])
  })

  test("an unreadable destination is reported, not skipped", () => {
    expect(
      destinationsOf(call("Balances", "transfer_keep_alive", { dest: { Raw: "0x00" } }))
    ).toEqual(["?"])
  })
})

/** A client that answers System.Account, nonce and HashedAccounts reads from a table. */
const fakeClient = (
  chain: Record<
    string,
    { nonce?: number; free?: bigint; record?: boolean; fail?: boolean; hang?: boolean }
  >,
  accountsEnabled = true
) =>
  ({
    storageOrDefault: async () => accountsEnabled,
    storage: async (_p: string, _i: string, [a]: string[]) => {
      const e = chain[a] ?? {}
      if (e.hang) return new Promise<never>(() => {})
      if (e.fail) throw new Error("connection closed")
      return { nonce: e.nonce ?? 0, data: { free: e.free ?? 0n, reserved: 0n, frozen: 0n } }
    },
    runtime: async () => ({
      storageKey: (_p: string, _i: string, [a]: string[]) => new TextEncoder().encode(a),
    }),
    nonce: async (a: string) => {
      const e = chain[a] ?? {}
      if (e.hang) return new Promise<number>(() => {})
      if (e.fail) throw new Error("connection closed")
      return e.nonce ?? 0
    },
    call: async (_m: string, [key]: string[]) => {
      const a = new TextDecoder().decode(
        Uint8Array.from(key.slice(2).match(/../g) ?? [], (b) => Number.parseInt(b, 16))
      )
      if (chain[a]?.fail) throw new Error("connection closed")
      return chain[a]?.record ? "0x020b00" : null
    },
  }) as unknown as SiltClient

describe("whether the chain knows an address", () => {
  const client = fakeClient({
    [ALICE]: { nonce: 3 }, // has sent
    [BOB]: { record: true }, // v1 account from genesis
    [CHARLIE]: {}, // never used
    [POLKADOT]: { fail: true },
    [KUSAMA]: { hang: true },
  })

  test("case 2: nonce > 0 or a v1 record is known; case 3: neither is unknown", async () => {
    expect(await chainKnows(client, ALICE)).toBe(true)
    expect(await chainKnows(client, BOB)).toBe(true)
    expect(await chainKnows(client, CHARLIE)).toBe(false)
  })

  test("a failed or slow lookup counts as unknown, never known", async () => {
    expect(await chainKnows(client, POLKADOT)).toBe(false)
    expect(await chainKnows(client, KUSAMA, 50)).toBe(false)
  })

  test("standings: own needs no lookup", async () => {
    expect(
      await standings(client, [ALICE, BOB, CHARLIE, "5Own"], { own: ["5Own"], isMainnet: false })
    ).toEqual({
      [ALICE]: "known",
      [BOB]: "known",
      [CHARLIE]: "unknown",
      "5Own": "own",
    })
  })

  test("the signing step refuses an unknown address until the user confirms it", async () => {
    const pay = (dest: unknown) => call("Balances", "transfer_keep_alive", { dest, value: 1 })
    await expect(
      assertRecipientsCleared(client, pay(ALICE), { own: [], isMainnet: true })
    ).resolves.toBeUndefined()
    await expect(
      assertRecipientsCleared(client, pay(CHARLIE), { own: [], isMainnet: true })
    ).rejects.toThrow(ADDRESS_TEXT.refused)
    await expect(
      assertRecipientsCleared(client, pay(CHARLIE), {
        own: [],
        confirmed: [CHARLIE],
        isMainnet: true,
      })
    ).resolves.toBeUndefined()
    // nested in a batch: still stopped
    const batch = call("Utility", "batch_all", { calls: [pay(ALICE), pay(CHARLIE)] })
    await expect(
      assertRecipientsCleared(client, batch, { own: [], isMainnet: true })
    ).rejects.toThrow()
    // unreadable: never confirmable
    await expect(
      assertRecipientsCleared(client, pay({ Raw: "0x" }), {
        own: [],
        confirmed: ["?"],
        isMainnet: true,
      })
    ).rejects.toThrow()
  })
})

// Its key works only if the new chain carried it over, so it isn't own just by being in the wallet.
describe("an earlier account of the wallet's own (audit WA-1)", () => {
  const LOST = CHARLIE
  const CARRIED = BOB
  const client = fakeClient({ [CARRIED]: { record: true }, [LOST]: {}, [ALICE]: { fail: true } })
  const mine = ownAccounts([
    { type: "keypair", curve: "silt-mldsa65", address: "5New", name: "", createdAt: 0 },
    { type: "keypair", curve: "silt-legacy-mldsa65", address: LOST, name: "", createdAt: 0 },
    { type: "keypair", curve: "silt-legacy-mldsa65", address: CARRIED, name: "", createdAt: 0 },
    { type: "keypair", curve: "silt-legacy-mldsa65", address: ALICE, name: "", createdAt: 0 },
    { type: "watch-only", isPortfolio: true, address: "5Watched", name: "", createdAt: 0 },
  ])

  test("is kept apart from the accounts that always count as own", () => {
    expect(mine).toEqual({ own: ["5New"], earlier: [LOST, CARRIED, ALICE] })
  })

  test("mainnet: own only if it was carried over, and never own when that can't be read", async () => {
    const all = [LOST, CARRIED, ALICE, "5New"]
    expect(await standings(client, all, { ...mine, isMainnet: true })).toEqual({
      [LOST]: "lost",
      [CARRIED]: "own",
      [ALICE]: "unchecked",
      "5New": "own",
    })
    const off = fakeClient({ [CARRIED]: { record: true } }, false)
    expect(await standings(off, [CARRIED], { ...mine, isMainnet: true })).toEqual({
      [CARRIED]: "unchecked",
    })
  })

  test("another network: an address like any other, with the usual stop screen", async () => {
    expect(await standings(client, [LOST, CARRIED, ALICE], { ...mine, isMainnet: false })).toEqual({
      [LOST]: "unknown",
      [CARRIED]: "own",
      [ALICE]: "unknown",
    })
  })

  const calls: [string, (to: string) => DecodedCall][] = [
    ["SILT", (dest) => call("Balances", "transfer_keep_alive", { dest, value: 1 })],
    ["subnet tokens", (to) => call("SubtensorModule", "transfer_alpha", { dest_coldkey: to })],
    ["staking rewards", (to) => call("Staking", "set_payee", { payee: { Account: to } })],
    ["a first stake's rewards", (to) => call("Staking", "bond", { payee: { Account: to } })],
    ["a child hotkey", (to) => call("SubtensorModule", "set_children", { children: [[1n, to]] })],
    ["a proxy", (to) => call("Proxy", "add_proxy", { delegate: { Id: to } })],
    [
      "a payment in a batch",
      (dest) =>
        call("Utility", "batch_all", {
          calls: [call("Balances", "transfer_keep_alive", { dest, value: 1 })],
        }),
    ],
  ]
  test.each(
    calls
  )("mainnet: %s never goes to one that was lost or can't be checked", async (_, to) => {
    const on = { ...mine, isMainnet: true }
    // not by confirming it, and not by calling it own or silt_ as well
    const more = { ...on, own: [LOST, ALICE], silt: [LOST, ALICE], confirmed: [LOST, ALICE] }
    await expect(assertRecipientsCleared(client, to(LOST), on)).rejects.toThrow(
      ADDRESS_TEXT.lostBody
    )
    await expect(assertRecipientsCleared(client, to(LOST), more)).rejects.toThrow(
      ADDRESS_TEXT.lostBody
    )
    await expect(assertRecipientsCleared(client, to(ALICE), more)).rejects.toThrow(
      ADDRESS_TEXT.uncheckedBody
    )
    await expect(assertRecipientsCleared(client, to(CARRIED), on)).resolves.toBeUndefined()
  })
})

describe("with the Silt v2 runtime", () => {
  test("decoded transfers, alpha sends and reward payees name the 5… account", async () => {
    const { nposRuntime } = await import("./fixtures/runtime")
    const rt = nposRuntime()
    const dec = (p: string, f: string, a: unknown) =>
      rt.decodeCall(rt.composeCall(p, f, a)) as DecodedCall
    expect(
      destinationsOf(dec("Balances", "transfer_keep_alive", { dest: { Id: ALICE }, value: 1n }))
    ).toEqual([ALICE])
    expect(
      destinationsOf(dec("Balances", "transfer_all", { dest: { Id: BOB }, keep_alive: false }))
    ).toEqual([BOB])
    expect(
      destinationsOf(
        dec("SubtensorModule", "transfer_alpha", { dest_coldkey: CHARLIE, netuid: 1, amount: 1n })
      )
    ).toEqual([CHARLIE])
    expect(destinationsOf(dec("Staking", "set_payee", { payee: { Account: BOB } }))).toEqual([BOB])
    // A Polkadot-format address encodes to the same key: the decoded call can't tell, which is
    // why a site's arguments are checked before encoding (assertSiltAddresses).
    expect(
      destinationsOf(dec("Balances", "transfer_keep_alive", { dest: { Id: POLKADOT }, value: 1n }))
    ).toEqual([ALICE])
  })
})

describe("a site's arguments", () => {
  test("Silt 5… recipients pass; other networks, hex and silt_ are refused, never converted", () => {
    expect(() => assertSiltAddresses(core, { dest: { Id: ALICE }, value: "1" })).not.toThrow()
    expect(() => assertSiltAddresses(core, { payee: { Account: BOB } })).not.toThrow()
    expect(() => assertSiltAddresses(core, { payee: "Staked" })).not.toThrow()
    expect(() => assertSiltAddresses(core, { hotkey: POLKADOT })).not.toThrow() // not a recipient
    expect(code(() => assertSiltAddresses(core, { dest: { Id: POLKADOT } }))).toBe("other-network")
    expect(code(() => assertSiltAddresses(core, { dest_coldkey: KUSAMA }))).toBe("other-network")
    expect(
      code(() => assertSiltAddresses(core, { payee: { Account: `0x${"11".repeat(32)}` } }))
    ).toBe("other-network")
    expect(code(() => assertSiltAddresses(core, { dest: { Id: `0x${"11".repeat(20)}` } }))).toBe(
      "other-network"
    )
    expect(code(() => assertSiltAddresses(core, { dest: SILT.replace("silt_", "tao_") }))).toBe(
      "bittensor"
    )
    expect(code(() => assertSiltAddresses(core, { dest: SILT }))).toBe("not-silt")
    // nested calls
    expect(
      code(() =>
        assertSiltAddresses(core, {
          calls: [{ args: { dest: { Id: ALICE } } }, { args: { dest: POLKADOT } }],
        })
      )
    ).toBe("other-network")
  })
})

/**
 * Account-typed call arguments that don't pay or credit anyone: validators and hotkeys, signers,
 * proxies, admin targets. Anything new in the runtime must be added here or to DEST_ARGS.
 */
const DOESNT_PAY = new Set([
  // root-only (sudo / admin), never signed by a wallet user
  ...[
    "force_transfer.source",
    "force_unreserve.who",
    "upgrade_accounts.who",
    "force_set_balance.who",
  ].map((x) => `Balances.${x}`),
  "Sudo.set_key.new",
  "Sudo.sudo_as.who",
  "AdminUtils.sudo_set_sn_owner_hotkey.hotkey",
  "AdminUtils.sudo_set_tao_usd_price_oracle.oracle",
  "SafeMode.force_slash_deposit.account",
  "SafeMode.release_deposit.account",
  "SafeMode.force_release_deposit.account",
  "Staking.set_invulnerables.invulnerables",
  "Staking.force_unstake.stash",
  "Staking.reap_stash.stash",
  "Staking.force_apply_min_commission.validator_stash",
  "Staking.restore_ledger.stash",
  "Staking.restore_ledger.maybe_controller",
  "Staking.migrate_currency.stash",
  "Staking.manual_slash.validator_stash",
  "Staking.update_payee.controller",
  "Staking.deprecate_controller_batch.controllers",
  "SubtensorModule.reset_coldkey_swap.coldkey",
  "SubtensorModule.reset_coldkey_swap_keep_locked.coldkey",
  "SubtensorModule.swap_coldkey.old_coldkey",
  // validators, hotkeys and stashes the call acts on (the SILT or alpha stays the signer's)
  ...[
    "decrease_take.hotkey",
    "increase_take.hotkey",
    "register.hotkey",
    "register.coldkey",
    "burned_register.hotkey",
    "pow_register.hotkey",
    "swap_hotkey.hotkey",
    "swap_hotkey.new_hotkey",
    "swap_hotkey_v2.hotkey",
    "swap_hotkey_v2.new_hotkey",
    "set_childkey_take.hotkey",
    "register_network.hotkey",
    "register_network_with_identity.hotkey",
    "move_stake.origin_hotkey",
    "move_stake.destination_hotkey",
    "transfer_stake.hotkey",
    "try_associate_hotkey.hotkey",
    "recycle_alpha.hotkey",
    "burn_alpha.hotkey",
    "set_coldkey_auto_stake_hotkey.hotkey",
    "register_limit.hotkey",
    "lock_stake.hotkey",
    "move_lock.destination_hotkey",
    "transfer_stake_and_hotkey.origin_hotkey",
    "transfer_stake_and_hotkey.destination_hotkey",
    "mint_gamma_with_stake.origin_hotkey",
    "mint_gamma_with_stake.destination_hotkey",
    "move_gamma.origin_hotkey",
    "move_gamma.destination_hotkey",
    "close_gamma_deposit.hotkey",
    "set_gamma_deposit_daily_spend_cap.hotkey",
    "deposit_gamma.hotkey",
    "withdraw_gamma.hotkey",
    "transfer_gamma.origin_hotkey",
    "transfer_gamma.destination_hotkey",
    "set_service.hotkey",
    "set_mech_weight_delegate.delegate",
    "set_mechanism_weights_for.hotkey",
    "commit_mechanism_weights_for.hotkey",
    "reveal_mechanism_weights_for.hotkey",
    "commit_timelocked_mechanism_weights_for.hotkey",
    "disassociate_hotkey.hotkey",
    "stake_alpha.hotkey",
    "unstake_alpha.hotkey",
  ].map((x) => `SubtensorModule.${x}`),
  "SubtensorModule.set_children.hotkey",
  "Staking.nominate.targets",
  "Staking.payout_stakers.validator_stash",
  "Staking.payout_stakers_by_page.validator_stash",
  "Staking.kick.who",
  "Staking.chill_other.stash",
  "OrderBook.place_offer.stake_to",
  "OrderBook.place_offer.from_hotkey",
  "Commitments.set_commitment_to.hotkey",
  // signers and origins (the nested call itself is walked separately)
  "Utility.dispatch_as.as_origin",
  "Utility.dispatch_as_fallible.as_origin",
  ...[
    "as_multi_threshold_1",
    "as_multi",
    "approve_as_multi",
    "cancel_as_multi",
    "poke_deposit",
    "as_multi_threshold_1_safe",
    "as_multi_safe",
    "approve_as_multi_safe",
    "cancel_as_multi_safe",
    "poke_deposit_safe",
  ].map((x) => `Multisig.${x}.other_signatories`),
  // proxies that use or remove control (add_proxy's delegate is checked as a recipient)
  ...[
    "proxy.real",
    "remove_proxy.delegate",
    "kill_pure.spawner",
    "announce.real",
    "remove_announcement.real",
    "reject_announcement.delegate",
    "proxy_announced.delegate",
    "proxy_announced.real",
    "set_real_pays_fee.delegate",
    "kill_safe_pure.spawner",
  ].map((x) => `Proxy.${x}`),
  // a post-quantum key descriptor and the account paying its deposit (the signer)
  "HashedAccounts.register_derived.descriptor",
  "HashedAccounts.register_derived_sponsored.descriptor",
  "HashedAccounts.register_derived_sponsored.deposit_payer",
  "HashedAccounts.check_derived.descriptor",
])

// biome-ignore lint/suspicious/noExplicitAny: the registry is untyped JSON
type RegType = { path?: string[]; def: Record<string, any> }

/** Every call argument whose type holds an AccountId32, as "Pallet.call.argument". */
function accountArguments(rt: { registryJson(): string }): string[] {
  const types = new Map<number, RegType>(
    (JSON.parse(rt.registryJson()).types as { id: number; type: RegType }[]).map((x) => [
      x.id,
      x.type,
    ])
  )
  const last = (t: RegType) => t.path?.[t.path.length - 1]
  const holds = (id: number, seen: Set<number> = new Set()): boolean => {
    const t = types.get(id)
    if (!t || seen.has(id)) return false
    if (last(t) === "AccountId32") return true
    if (last(t) === "RuntimeCall") return false // nested calls are walked on their own
    seen.add(id)
    const [kind, v] = Object.entries(t.def)[0]
    if (kind === "composite")
      return (v.fields ?? []).some((f: { type: number }) => holds(f.type, seen))
    if (kind === "variant")
      return (v.variants ?? []).some((x: { fields?: { type: number }[] }) =>
        (x.fields ?? []).some((f) => holds(f.type, seen))
      )
    if (kind === "sequence" || kind === "array" || kind === "compact") return holds(v.type, seen)
    if (kind === "tuple") return (v as number[]).some((x) => holds(x, seen))
    return false
  }
  const call = [...types.values()].find((t) => last(t) === "RuntimeCall")!
  const out: string[] = []
  for (const pallet of call.def.variant.variants)
    for (const fn of types.get(pallet.fields[0].type)!.def.variant.variants)
      for (const f of fn.fields ?? [])
        if (holds(f.type)) out.push(`${pallet.name}.${fn.name}.${f.name}`)
  return out
}

describe("every account a call names is checked or known not to pay (WA-L1)", () => {
  for (const name of ["testnet-502", "npos"] as const)
    test(`runtime ${name}`, async () => {
      const { nposRuntime } = await import("./fixtures/runtime")
      const args = accountArguments(nposRuntime(name))
      expect(args.length).toBeGreaterThan(100)
      const checked = (a: string) => {
        const [pallet, fn, field] = a.split(".")
        return (
          DEST_ARGS.has(field) || field === "payee" || CALL_DEST_ARGS[`${pallet}.${fn}`] === field
        )
      }
      const neither = args.filter((a) => !checked(a) && !DOESNT_PAY.has(a))
      expect(neither, "add these to DEST_ARGS (they pay) or DOESNT_PAY (they don't)").toEqual([])
      // and nothing is on both lists
      expect(args.filter((a) => checked(a) && DOESNT_PAY.has(a))).toEqual([])
      // the calls that pay are the ones we expect
      expect(args.filter(checked).sort()).toEqual(
        [
          "Balances.force_transfer.dest",
          "Balances.transfer_all.dest",
          "Balances.transfer_allow_death.dest",
          "Balances.transfer_keep_alive.dest",
          "Contracts.call.dest",
          "Contracts.call_old_weight.dest",
          "Contracts.set_code.dest",
          "Proxy.add_proxy.delegate",
          "SubtensorModule.set_children.children",
          "Staking.bond.payee",
          "Staking.set_payee.payee",
          "SubtensorModule.announce_coldkey_swap_v2.new_coldkey",
          "SubtensorModule.schedule_swap_coldkey.new_coldkey",
          "SubtensorModule.spend_gamma.service",
          "SubtensorModule.swap_coldkey.new_coldkey",
          "SubtensorModule.swap_coldkey_announced.new_coldkey",
          "SubtensorModule.transfer_alpha.dest_coldkey",
          "SubtensorModule.transfer_gamma.destination_coldkey",
          "SubtensorModule.transfer_stake.destination_coldkey",
          "SubtensorModule.transfer_stake_and_hotkey.destination_coldkey",
        ].sort()
      )
    })
})

describe("approvals that carry only a hash (WA-L2)", () => {
  test("approve_as_multi can't be checked, so it is refused", async () => {
    const pay = call("Multisig", "approve_as_multi", {
      threshold: 2,
      other_signatories: [BOB],
      maybe_timepoint: null,
      call_hash: `0x${"00".repeat(32)}`,
      max_weight: {},
    })
    expect(destinationsOf(pay)).toEqual(["?"])
    expect(destinationsOf({ ...pay, call_function: "approve_as_multi_safe" })).toEqual(["?"])
    await expect(
      assertRecipientsCleared(fakeClient({}), pay, { own: [], confirmed: ["?"], isMainnet: true })
    ).rejects.toThrow()
  })
})

describe("child hotkeys and proxy delegates (Lee, Dec 11)", () => {
  test("are checked like a payee, with the real runtime's shapes", async () => {
    const { nposRuntime } = await import("./fixtures/runtime")
    const rt = nposRuntime("testnet-502")
    const dec = (p: string, f: string, a: unknown) =>
      rt.decodeCall(rt.composeCall(p, f, a)) as DecodedCall
    const children = dec("SubtensorModule", "set_children", {
      hotkey: ALICE,
      netuid: 1,
      children: [
        [100n, BOB],
        [5n, CHARLIE],
      ],
    })
    expect(destinationsOf(children)).toEqual([BOB, CHARLIE])
    const proxy = dec("Proxy", "add_proxy", {
      delegate: { Id: CHARLIE },
      proxy_type: "Any",
      delay: 0,
    })
    expect(destinationsOf(proxy)).toEqual([CHARLIE])
    // remove_proxy's delegate is not a recipient
    expect(
      destinationsOf(
        dec("Proxy", "remove_proxy", { delegate: { Id: CHARLIE }, proxy_type: "Any", delay: 0 })
      )
    ).toEqual([])
    const client = fakeClient({ [BOB]: { nonce: 1 } })
    await expect(
      assertRecipientsCleared(client, children, { own: [], isMainnet: true })
    ).rejects.toThrow(ADDRESS_TEXT.refused)
    await expect(
      assertRecipientsCleared(client, children, { own: [], confirmed: [CHARLIE], isMainnet: true })
    ).resolves.toBeUndefined()
    await expect(
      assertRecipientsCleared(client, proxy, { own: [CHARLIE], isMainnet: true })
    ).resolves.toBeUndefined()
  })

  test("a site's child or delegate on another network is refused", () => {
    expect(code(() => assertSiltAddresses(core, { children: [[1, POLKADOT]] }))).toBe(
      "other-network"
    )
    expect(code(() => assertSiltAddresses(core, { delegate: KUSAMA }))).toBe("other-network")
  })
})
