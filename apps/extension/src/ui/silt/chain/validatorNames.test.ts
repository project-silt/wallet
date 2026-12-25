// SPDX-License-Identifier: GPL-3.0-or-later
// W7's list for validator names in 4.3.3: a name stands alone only if it can't be mistaken.
import { encodeAddressSs58 } from "@talismn/crypto"
import { describe, expect, test } from "vitest"
import type { SiltClient } from "./client"
import { type DecodedCall, describeCall, NAME_NOTE } from "./describe"
import { nposRuntime } from "./fixtures/runtime"
import { safeName, siltOf, validatorLabels, validatorNames, validatorText } from "./validatorNames"

const key = (n: number) => encodeAddressSs58(new Uint8Array(32).fill(n), 42)
const ME = key(1)
const [A, B, C, D] = [key(10), key(11), key(12), key(13)] // validators' accounts
const [HA, HA2, HB, HC] = [key(20), key(21), key(22), key(23)] // hotkeys: two of A's, B's, C's
const SILT = 1_000_000_000n
const rt = nposRuntime()
const hex = (s: string) => `0x${Buffer.from(s).toString("hex")}`
const decoded = (pallet: string, fn: string, args: Record<string, unknown>) =>
  rt.decodeCall(rt.composeCall(pallet, fn, args)) as DecodedCall

type Chain = {
  names: Record<string, string>
  validators?: string[]
  /** at the newest block */
  stakes?: { hotkey: string; netuid: number; stake: bigint }[]
  /** at the finalized one, where it isn't the same */
  finalStakes?: { hotkey: string; netuid: number; stake: bigint }[]
  fails?: string
  hangs?: string
  reads?: string[]
}
function chain({
  names,
  validators = [A, B, C],
  stakes = [],
  finalStakes = stakes,
  fails,
  hangs,
  reads = [],
}: Chain) {
  const owner: Record<string, string> = { [HA]: A, [HA2]: A, [HB]: B, [HC]: C }
  const answer = async (item: string, value: unknown, at: string | undefined) => {
    reads.push(`${item}@${at}`)
    if (item === fails) throw new Error("no answer")
    if (item === hangs) return new Promise(() => {})
    return value
  }
  return {
    runtime: async () => ({ storageKey: () => new Uint8Array(4) }),
    call: async (method: string, params: unknown[] = []) =>
      method === "chain_getFinalizedHead" ? "0xf1" : answer("record", null, params[1] as string),
    storageMap: (_: string, item: string, __: unknown[], at?: string) =>
      answer(
        item,
        item === "IdentitiesV2"
          ? Object.entries(names).map(([k, v]) => [[k], { name: hex(v) }])
          : validators.map((v) => [[v], {}]),
        at
      ),
    storage: (_: string, item: string, params: unknown[], at?: string) => {
      const uid = [HA, HB, HC].indexOf(String(params[1]))
      return answer(
        item,
        {
          Owner: owner[String(params[0])],
          OwnedHotkeys: Object.keys(owner).filter((h) => owner[h] === params[0]),
          Uids: uid < 0 ? null : uid,
          ValidatorPermit: [true, true, false],
        }[item],
        at
      )
    },
    runtimeApi: (_: string, method: string, __: unknown[], at?: string) =>
      answer(method, at ? finalStakes : stakes, at),
  } as unknown as SiltClient
}
const nominate = (...targets: string[]) =>
  decoded("Staking", "nominate", { targets: targets.map((Id) => ({ Id })) })
const stake = (hotkey: string) =>
  decoded("SubtensorModule", "stake_alpha", { hotkey, netuid: 2, amount: SILT })
const unstake = (hotkey: string) =>
  decoded("SubtensorModule", "unstake_alpha", { hotkey, netuid: 2, amount: SILT })
/** only the words */
const textsOf = async (...given: Parameters<typeof validatorLabels>) =>
  Object.fromEntries(Object.entries(await validatorLabels(...given)).map(([k, v]) => [k, v.text]))
const short = (a: string) => `${a.slice(0, 5)}…${a.slice(-5)}`

describe("which names can be shown", () => {
  test.each([
    ["", undefined],
    ["\u200b\u2060 ..", undefined],
    ["silt_AgQH…7Q4q", undefined],
    ["My Silt_ Node", undefined],
    ["ѕіlt_AgQH", undefined],
    ["s1lt＿AgQH", undefined],
    ["5F4F…Drb", undefined],
    ["5F4Fgu...Kq", undefined],
    ["ORCA (5F4Fgu…rbKq)", undefined],
    ["node 5F4FgukCSdh3ju6xML3s8eLv", undefined],
    ["\u202eacro\u202c", "acro"],
    ["Fo\u00adun\u200ddry", "Foundry"],
    ["Silt Labs", "Silt Labs"],
    ["5 Elements", "5 Elements"],
  ])("%j is shown as %j", (given, shown) => expect(safeName(hex(given))).toBe(shown))

  test("a long name is visibly cut", () => {
    const name = safeName(hex("The Very Best Validator Of The Whole Network"))
    expect(name).toMatch(/…$/)
    expect([...name!].length).toBeLessThanOrEqual(32)
  })
})

describe("what a validator is called", () => {
  const say = async (names: Record<string, string>, account: string, kind: "stash" | "hotkey") =>
    validatorText(account, (await validatorNames(chain({ names }), [account], kind))[account])

  test("the only one of its name: the name alone", async () =>
    expect(await say({ [A]: "Acme", [B]: "Beta" }, A, "stash")).toBe("Acme"))
  test("no name: the short address", async () =>
    expect(await say({ [B]: "Beta" }, A, "stash")).toBe(short(A)))
  test("a look-alike anywhere on the chain: with the address", async () => {
    for (const other of ["ACME", "Аcme", "A.c.m.e", "Ácme", "Acrne"])
      expect(await say({ [A]: "Acme", [D]: other }, A, "stash")).toBe(`Acme (${short(A)})`)
  })
  // W7's pairs, VN-2
  test.each([
    ["Stake", "Sтake"],
    ["Kraken", "Kraкen"],
    ["Foundry", "Foundгy"],
    ["Acme", "αcme"],
    ["Acme", "Acмe"],
    ["Acme", "ᴀᴄᴍᴇ"],
    ["Acme", "Ꭺcme"],
    ["Lido", "Łido"],
    ["Solo", "Sølo"],
    ["Pool", "ꓑool"],
    ["Beta", "8eta"],
    ["Guard", "6uard"],
    ["Node", "Nocle"],
    ["Zeta", "2eta"],
  ])("%s and the fake %s: the fake has its address", async (real, fake) => {
    expect(await say({ [A]: fake, [D]: real }, A, "stash")).toContain(short(A))
  })
  test("another alphabet: always with the address", async () =>
    expect(await say({ [A]: "Ставка" }, A, "stash")).toBe(`Ставка (${short(A)})`))
  test("names that are the same once cut aren't the only ones", async () => {
    const long = "The Very Best Validator Of The Network"
    expect(await say({ [A]: `${long} A`, [D]: `${long} B` }, A, "stash")).toContain(short(A))
  })
  test("two hotkeys of one owner: each with its address", async () => {
    expect(await say({ [A]: "Acme" }, HA, "hotkey")).toBe(`Acme (${short(HA)})`)
    expect(await say({ [A]: "Acme" }, HA2, "hotkey")).toBe(`Acme (${short(HA2)})`)
    expect(await say({ [B]: "Beta" }, HB, "hotkey")).toBe("Beta")
  })
  test("a key record that belongs to another account: only the full address", () => {
    expect(siltOf(A, null)).toEqual({})
    const found = siltOf(A, `0x02${"00".repeat(1)}${"07".repeat(64)}`)
    expect(found).toEqual({ isMismatch: true })
    expect(validatorText(A, { name: "Acme", isUnique: true, ...found })).toBe(A)
  })
})

describe("in a review", () => {
  const names = { [A]: "Acme", [B]: "Beta", [C]: "Core", [D]: "Delta" }

  test("everything is read at one finalized block", async () => {
    const reads: string[] = []
    await validatorLabels(chain({ names, reads }), nominate(A, B), ME)
    expect(reads.length).toBeGreaterThan(3)
    expect(reads.every((r) => r.endsWith("@0xf1"))).toBe(true)
  })

  test("staking SILT: names, the note once, full addresses behind the button", async () => {
    const call = nominate(A, B)
    const validators = await validatorLabels(chain({ names }), call, ME)
    const d = describeCall(call, { validators })
    expect(d.lines.map(([, v]) => v)).toEqual(["Acme", "Beta"])
    expect(d.notes.filter((n) => n === NAME_NOTE)).toHaveLength(1)
    const exact = describeCall(call, { validators, exact: true })
    expect(exact.lines.map(([, v]) => v)).toEqual([A, B])
    expect(exact.notes).not.toContain(NAME_NOTE)
  })

  test("one that isn't a validator: its full address, whatever its name", async () => {
    const labels = await textsOf(chain({ names }), nominate(A, D), ME)
    expect(labels).toEqual({ [A]: "Acme", [D]: `${D} (not a current validator)` })
  })

  test("staking on a subnet needs a validator's permit there", async () => {
    expect(await textsOf(chain({ names }), stake(HB), ME)).toEqual({ [HB]: "Beta" })
    for (const hotkey of [HC, HA2])
      expect((await textsOf(chain({ names }), stake(hotkey), ME))[hotkey]).toBe(
        `${hotkey} (not a current validator)`
      )
  })

  test("unstaking: the name with the address, if there is stake to take back", async () => {
    const stakes = [{ hotkey: HC, netuid: 2, stake: 5n }]
    expect(await textsOf(chain({ names, stakes }), unstake(HC), ME)).toEqual({
      [HC]: `Core (${short(HC)})`,
    })
    expect(
      (await textsOf(chain({ names, stakes: [{ ...stakes[0], netuid: 3 }] }), unstake(HC), ME))[HC]
    ).toContain(HC)
  })

  test("a stake counts from the newest block, names from the finalized one (VN-6)", async () => {
    const stakes = [{ hotkey: HC, netuid: 2, stake: 5n }]
    const sell = decoded("OrderBook", "place_offer", {
      netuid: 2,
      side: "Sell",
      amount: SILT,
      price: { n: 1n, d: 1n },
      stake_to: null,
      from_hotkey: HC,
      on_limit: "Rest",
    })
    for (const call of [unstake(HC), sell]) {
      const reads: string[] = []
      // staked a moment ago, not final yet
      expect(await textsOf(chain({ names, stakes, finalStakes: [], reads }), call, ME)).toEqual({
        [HC]: `Core (${short(HC)})`,
      })
      const [own, rest] = [true, false].map((is) =>
        reads.filter((r) => r.startsWith("get_stake_info_for_coldkey@") === is)
      )
      expect(own).toEqual(["get_stake_info_for_coldkey@undefined"])
      expect(rest.length).toBeGreaterThan(3)
      expect(rest.every((r) => r.endsWith("@0xf1"))).toBe(true)
      // taken back a moment ago, which isn't final yet either: nothing is left there
      expect(await textsOf(chain({ names, finalStakes: stakes }), call, ME)).toEqual({
        [HC]: `${HC} (you have no stake there)`,
      })
    }
  })

  test("right for one call of a batch, not for the other: the warning stays", async () => {
    const part = (hotkey: string, netuid: number) =>
      rt.composeCall("SubtensorModule", "stake_alpha", { hotkey, netuid, amount: SILT })
    const stakes = [{ hotkey: HC, netuid: 2, stake: 5n }]
    const calls = [
      part(HC, 2),
      rt.composeCall("SubtensorModule", "unstake_alpha", { hotkey: HC, netuid: 2, amount: 1n }),
    ]
    for (const order of [calls, [...calls].reverse()])
      expect(
        await textsOf(
          chain({ names, stakes }),
          decoded("Utility", "batch_all", { calls: order }),
          ME
        )
      ).toEqual({ [HC]: `${HC} (not a current validator)` })
  })

  test("without a name the note about names isn't there", async () => {
    const call = nominate(A)
    const validators = await validatorLabels(chain({ names: {} }), call, ME)
    expect(describeCall(call, { validators })).toMatchObject({
      lines: [["Validator", short(A)]],
    })
    expect(describeCall(call, { validators }).notes).not.toContain(NAME_NOTE)
  })

  test("a batch: every validator by the same rules", async () => {
    const call = decoded("Utility", "batch_all", {
      calls: [
        rt.composeCall("Staking", "bond", { value: SILT, payee: "Staked" }),
        rt.composeCall("Staking", "nominate", { targets: [A, B, C, D].map((Id) => ({ Id })) }),
      ],
    })
    const mixed = { ...names, [C]: "8eta", [B]: "ASME", [A]: "A5ME" }
    const validators = await validatorLabels(chain({ names: mixed }), call, ME)
    const values = describeCall(call, { validators }).lines.map(([, v]) => v)
    expect(values).toEqual(
      expect.arrayContaining([
        `A5ME (${short(A)})`,
        `ASME (${short(B)})`,
        "8eta",
        `${D} (not a current validator)`,
      ])
    )
    expect(describeCall(call, { validators }).notes.filter((n) => n === NAME_NOTE)).toHaveLength(1)
  })

  test.each([
    "IdentitiesV2",
    "record",
    "Validators",
  ])("%s can't be read: full addresses", async (fails) => {
    const labels = await validatorLabels(chain({ names, fails }), nominate(A, B), ME)
    expect(labels).toEqual({})
    expect(describeCall(nominate(A, B), { validators: labels }).lines.map(([, v]) => v)).toEqual([
      A,
      B,
    ])
  })

  test("a read that never ends: full addresses after the limit", async () =>
    expect(
      await validatorLabels(chain({ names, hangs: "IdentitiesV2" }), nominate(A), ME, 20)
    ).toEqual({}))

  test("who is paid never goes by a name from the chain", async () => {
    const call = decoded("Staking", "set_payee", { payee: { Account: A } })
    const validators = await validatorLabels(chain({ names }), call, ME)
    expect(validators).toEqual({})
    expect(
      JSON.stringify(
        describeCall(call, { validators: { [A]: { text: "Acme", hasName: true } } }).lines
      )
    ).toContain(A)
  })
})
