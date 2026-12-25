// SPDX-License-Identifier: GPL-3.0-or-later
// Lee's address rule (ADDRESS-RULE-DEC17.md) with W7's additions: users only ever see 5…
// addresses; a pasted silt_ is checked, converted and shown only as "This is the Silt address
// 5…."; it then gets the same never-seen check as any 5…; known = nonce > 0 or a v1 (claimable)
// MlDsaAccounts record, so SILT alone doesn't count (BH-27, Lee Dec 22), and a failed or slow
// lookup counts as never seen.
import { validatorText } from "@ui/silt/chain/validatorNames"
// plain functions since Dec 17 (no state): called here outside a component
import {
  useShortAddress as shortOf,
  shownAddress,
  useShownAddress as shownOf,
} from "@ui/state/siltAddresses"
import { shortenAddress } from "@ui/util/shortenAddress"
import { describe, expect, test } from "vitest"
import type { SiltClient } from "./client"
import type { DecodedCall } from "./describe"
import { nodeCore } from "./fixtures/runtime"
import vectors from "./fixtures/silt_addresses.json"
import {
  ADDRESS_TEXT,
  AddressError,
  assertRecipientsCleared,
  chainKnows,
  classifyInput,
  convertedText,
  type RecipientCore,
  standings,
} from "./recipients"

const core = nodeCore() as unknown as RecipientCore
const [first] = vectors.accounts
const SILT = first.silt
const ACCOUNT = first.ss58
const ALICE = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
const POLKADOT = "15oF4uVJwmo4TdGW7VfQxNLavjCXviqxT9S1MgbjMNHr6Sp5"
const KUSAMA = "HNZata7iMYWmk5RvZRTiAsSDhV8366zq2YGb3tLH5Upf74F"

const outcome = (input: string) => {
  try {
    return classifyInput(core, input)
  } catch (e) {
    return e instanceof AddressError ? `refused: ${e.code}` : `other: ${(e as Error).message}`
  }
}
const flip = (c: string) => (c === "A" ? "B" : "A")

describe("a pasted silt_ address", () => {
  test("every vector is converted to its 5… account, and only that is kept", () => {
    for (const v of vectors.accounts)
      expect(outcome(v.silt), v.name).toEqual({ account: v.ss58, converted: true })
  })

  test("the only thing shown is the rule's sentence with the 5… address", () => {
    expect(convertedText(ACCOUNT)).toBe(`This is the Silt address ${ACCOUNT}.`)
    expect(convertedText(ACCOUNT)).not.toMatch(/silt_/)
  })

  test("outer whitespace is trimmed, and only that", () => {
    expect(outcome(`  ${SILT}\n`)).toEqual({ account: ACCOUNT, converted: true })
    expect(outcome(`\t${SILT} `)).toEqual({ account: ACCOUNT, converted: true })
  })

  test("refused: any one character changed, anywhere", () => {
    for (let i = "silt_".length; i < SILT.length; i++) {
      const changed = SILT.slice(0, i) + flip(SILT[i]) + SILT.slice(i + 1)
      const r = outcome(changed)
      expect(typeof r === "string" && r.startsWith("refused"), `position ${i}`).toBe(true)
    }
  })

  test("refused: wrong case, in the prefix or the body", () => {
    expect(outcome(SILT.replace("silt_", "SILT_"))).toBe("refused: typo")
    expect(outcome(SILT.replace("silt_", "Silt_"))).toBe("refused: typo")
    const i = [...SILT].findIndex((c, j) => j >= 5 && /[a-z]/.test(c))
    const swapped = SILT.slice(0, i) + SILT[i].toUpperCase() + SILT.slice(i + 1)
    expect(outcome(swapped)).toMatch(/^refused/)
  })

  test("refused: whitespace inside it, an empty field, or a cut-off address", () => {
    expect(outcome(`${SILT.slice(0, 50)} ${SILT.slice(50)}`)).toBe("refused: spaces")
    expect(outcome(`${SILT.slice(0, 50)}\n${SILT.slice(50)}`)).toBe("refused: spaces")
    expect(outcome("")).toBe("refused: empty")
    expect(outcome("   ")).toBe("refused: empty")
    expect(outcome("silt_")).toMatch(/^refused/)
    for (const n of [1, 4, 10, 50, 99])
      expect(outcome(SILT.slice(0, -n)), `${n} short`).toMatch(/^refused/)
  })

  test("a typo gets the rule's message", () => {
    const typo = SILT.slice(0, 40) + flip(SILT[40]) + SILT.slice(41)
    expect(() => classifyInput(core, typo)).toThrow(
      "This address has a typo: its check digits don't match. Copy it again."
    )
  })
})

describe("a 5… address", () => {
  test("a valid Silt address (prefix 42) is taken as it is", () => {
    expect(outcome(ALICE)).toEqual({ account: ALICE })
    expect(outcome(ACCOUNT)).toEqual({ account: ACCOUNT })
  })

  test("refused: a wrong checksum (one character changed)", () => {
    for (const i of [1, 10, 25, 40, 47]) {
      const changed = ALICE.slice(0, i) + (ALICE[i] === "a" ? "b" : "a") + ALICE.slice(i + 1)
      expect(outcome(changed), `position ${i}`).toMatch(/^refused/)
    }
  })

  test("refused: any other network's prefix, never converted", () => {
    expect(outcome(POLKADOT)).toBe("refused: other-network")
    expect(outcome(KUSAMA)).toBe("refused: other-network")
  })
})

describe("other formats are refused and never converted", () => {
  test("tao_, 0x…, raw hex and other prefixes", () => {
    expect(outcome(SILT.replace("silt_", "tao_"))).toBe("refused: bittensor")
    expect(outcome(`0x${"ab".repeat(20)}`)).toBe("refused: other-network")
    expect(outcome(`0x${"ab".repeat(32)}`)).toBe("refused: other-network")
    expect(outcome("ab".repeat(32))).toBe("refused: other-network")
    expect(outcome(SILT.replace("silt_", "dot_"))).toBe("refused: other-network")
  })
})

/** A client that answers System.Account and HashedAccounts reads from a table. */
const fakeClient = (
  chain: Record<
    string,
    {
      nonce?: number
      free?: bigint
      reserved?: bigint
      record?: boolean
      fail?: boolean
      hang?: boolean
    }
  >
) =>
  ({
    runtime: async () => ({
      storageKey: (_p: string, _i: string, [a]: string[]) => new TextEncoder().encode(a),
    }),
    storage: async (_p: string, _i: string, [a]: string[]) => {
      const e = chain[a] ?? {}
      if (e.hang) return new Promise<never>(() => {})
      if (e.fail) throw new Error("connection closed")
      if (!e.nonce && !e.free && !e.reserved) return null
      return {
        nonce: e.nonce ?? 0,
        data: { free: e.free ?? 0n, reserved: e.reserved ?? 0n, frozen: 0n },
      }
    },
    nonce: async (a: string) => chain[a]?.nonce ?? 0,
    call: async (_m: string, [key]: string[]) => {
      const a = new TextDecoder().decode(
        Uint8Array.from(key.slice(2).match(/../g) ?? [], (b) => Number.parseInt(b, 16))
      )
      if (chain[a]?.fail) throw new Error("connection closed")
      if (chain[a]?.hang) return new Promise<never>(() => {})
      return chain[a]?.record ? "0x020b00" : null
    },
  }) as unknown as SiltClient

const pay = (dest: string): DecodedCall => ({
  call_module: "Balances",
  call_function: "transfer_keep_alive",
  call_args: [
    { name: "dest", type: "MultiAddress", value: { Id: dest } },
    { name: "value", type: "Balance", value: 1 },
  ],
})

describe("known = nonce > 0 or a v1 record; SILT alone isn't (W7, BH-27)", () => {
  const [A, B, C, D, E, F] = vectors.accounts.slice(0, 6).map((v) => v.ss58)
  const client = fakeClient({
    [A]: {},
    [B]: { nonce: 1 },
    [C]: { free: 1n },
    [D]: { reserved: 1n },
    [E]: { record: true },
    [F]: { fail: true },
  })

  test("a nonce or a v1 record makes an address known; free or reserved SILT doesn't", async () => {
    expect(await chainKnows(client, A)).toBe(false)
    expect(await chainKnows(client, B)).toBe(true)
    expect(await chainKnows(client, C)).toBe(false)
    expect(await chainKnows(client, D)).toBe(false)
    expect(await chainKnows(client, E)).toBe(true)
  })

  test("a lookup that fails or times out counts as never seen", async () => {
    expect(await chainKnows(client, F)).toBe(false)
    expect(await chainKnows(fakeClient({ [A]: { hang: true, free: 5n } }), A, 50)).toBe(false)
  })

  test("a converted silt_ gets the same check: no pass for having been typed as silt_", async () => {
    const { account } = classifyInput(core, vectors.accounts[0].silt)
    expect(account).toBe(A)
    expect(await standings(client, [account], { own: [], isMainnet: true })).toEqual({
      [account]: "unknown",
    })
    await expect(
      assertRecipientsCleared(client, pay(account), { own: [], isMainnet: true })
    ).rejects.toThrow(ADDRESS_TEXT.refused)
    await expect(
      assertRecipientsCleared(client, pay(account), {
        own: [],
        isMainnet: true,
        confirmed: [account],
      })
    ).resolves.toBeUndefined()
  })
})

describe("the words", () => {
  test("the stop screen reads as the rule's text", () => {
    expect(`${ADDRESS_TEXT.stopTitle}. ${ADDRESS_TEXT.stopBody}`).toBe(
      "Silt hasn't seen this address before. If it came from Bittensor, Polkadot or an exchange, SILT sent to it is lost for good."
    )
    expect(ADDRESS_TEXT.stopTick).toBe("I've checked this address comes from a Silt wallet.")
  })

  test("no silt_, SS58, AccountId, legacy, ML-DSA or v1 account in any address text", () => {
    for (const [key, text] of Object.entries(ADDRESS_TEXT))
      expect(text, key).not.toMatch(
        /silt_|SS58|AccountId|legacy|ML-DSA|Falcon|v1 account|prefix 42/i
      )
  })
})

describe("only 5… addresses are shown", () => {
  test("every account shows its 5… address, in full or short", async () => {
    for (const v of vectors.accounts) {
      expect(shownOf(v.ss58)).toBe(v.ss58)
      expect(await shownAddress(v.ss58)).toBe(v.ss58)
      expect(shortOf(v.ss58)).toMatch(/^5\w{4}…\w{5}$/)
    }
  })

  test("lists shorten as 5EPaW…kA3Yo", () => {
    expect(shortenAddress(ALICE)).toBe("5Grwv…KutQY")
  })

  test("a validator with a known silt_ form shows its name or 5… address, never silt_", () => {
    const silt = SILT
    expect(validatorText(ACCOUNT, { name: "Acme", isUnique: true, silt })).toBe("Acme")
    expect(validatorText(ACCOUNT, { name: "Acme", isUnique: false, silt })).toBe(
      `Acme (${shortenAddress(ACCOUNT)})`
    )
    expect(validatorText(ACCOUNT, { isUnique: false, silt })).toBe(shortenAddress(ACCOUNT))
  })
})
