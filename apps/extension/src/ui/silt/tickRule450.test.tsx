// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0, BH-27 (bug hunt; Lee's decision, Dec 22). The review showed "✓ Silt account" for //Alice
// (5GrwvaEF…), a public sr25519 test key that can never sign on Silt, once someone sent it SILT:
// the Dec 17 rule counted any balance. Anyone can fund any address, so a balance proves nothing.
// Now "✓ Silt account" needs the account to have signed on Silt (nonce > 0) or be a first-chain
// account carried over at genesis, whose SILT can be claimed (a v1 MlDsaAccounts record). Well-
// known test keys (//Alice to //Ferdie and //stash, sr25519 and ed25519) are named as such.
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, test, vi } from "vitest"

// the drawer's imports reach the wallet's stores, which expect an extension
vi.hoisted(() => {
  const store = {
    get: async () => ({}),
    set: async () => {},
    remove: async () => {},
    onChanged: { addListener: () => {}, removeListener: () => {} },
  }
  ;(globalThis as Record<string, unknown>).chrome = {
    storage: {
      local: store,
      session: store,
      sync: store,
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
    runtime: { id: "test", getURL: (p: string) => p },
  }
})

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (s: string) => s }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}))

vi.mock("@talismn/icons", async (real) => ({
  ...(await real<object>()),
  AlertCircleIcon: () => null,
}))

import { UnknownRecipientDrawer } from "@ui/domains/Transactions/UnknownRecipientDrawer"
import type { SiltClient } from "./chain/client"
import {
  ADDRESS_TEXT,
  assertRecipientsCleared,
  chainKnows,
  isPublicTestKey,
  standings,
} from "./chain/recipients"

afterEach(cleanup)

const ALICE = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
// Silt-shaped addresses that aren't test keys (from the address vectors' range of 5… forms)
const FUNDED = "5Ec6713d5d79Fe52imJRxQ5gk43Z1UEWK5HzmJSwvWEYCpfF"
const SIGNED = "5H2jfM6FRDHtmeg9k8mpztp66AFTwhuGrArKdQPEe2o3Vxy6"
const V1 = "5CSbZ7wG456oty4WoiX6a1J88VUbrCXLhrKVJ9q95BsYH4TZ"
const NEW_RECORD = "5DfhGyQdFobKM8NsWvEeAKk5EQQgYe9AydgJ7rMB6E1EqRzV"

type Entry = { nonce?: number; free?: bigint; v1?: boolean; accounts?: boolean }
const fakeClient = (chain: Record<string, Entry>) =>
  ({
    storage: async (_p: string, _i: string, [a]: string[]) => ({
      nonce: chain[a]?.nonce ?? 0,
      data: { free: chain[a]?.free ?? 0n, reserved: 0n, frozen: 0n },
    }),
    runtime: async () => ({
      storageKey: (_p: string, item: string, [a]: string[]) =>
        new TextEncoder().encode(`${item}/${a}`),
    }),
    call: async (_m: string, [key]: string[]) => {
      const [item, a] = new TextDecoder()
        .decode(Uint8Array.from(key.slice(2).match(/../g) ?? [], (b) => Number.parseInt(b, 16)))
        .split("/")
      if (item === "MlDsaAccounts" && chain[a]?.v1) return "0x020b00"
      if (item === "Accounts" && chain[a]?.accounts) return "0x01"
      return null
    },
  }) as unknown as SiltClient

const client = fakeClient({
  // the bug hunt's case: //Alice, funded by the faucet, never signed
  [ALICE]: { free: 10_000_000_000n },
  [FUNDED]: { free: 5_000_000_000n },
  [SIGNED]: { nonce: 4 },
  [V1]: { v1: true, free: 2_000_000_000n },
  [NEW_RECORD]: { accounts: true },
})

describe("which addresses get ✓ Silt account", () => {
  test("//Alice, funded but a public test key, is not known, and is named a test key", async () => {
    expect(await chainKnows(client, ALICE)).toBe(false)
    expect(isPublicTestKey(ALICE)).toBe(true)
  })

  test("a funded address that never signed is not known", async () => {
    expect(await chainKnows(client, FUNDED)).toBe(false)
    expect(isPublicTestKey(FUNDED)).toBe(false)
  })

  test("an address that has signed (nonce > 0) is known", async () => {
    expect(await chainKnows(client, SIGNED)).toBe(true)
  })

  test("a first-chain account carried over (v1 record, claimable) is known", async () => {
    expect(await chainKnows(client, V1)).toBe(true)
  })

  test("a newer Accounts record alone isn't proof: not known", async () => {
    expect(await chainKnows(client, NEW_RECORD)).toBe(false)
  })

  test("the review: //Alice and the funded address need the stop screen; the others don't", async () => {
    expect(
      await standings(client, [ALICE, FUNDED, SIGNED, V1], { own: [], isMainnet: true })
    ).toEqual({ [ALICE]: "unknown", [FUNDED]: "unknown", [SIGNED]: "known", [V1]: "known" })
    const pay = (dest: string) => ({
      call_module: "Balances",
      call_function: "transfer_keep_alive",
      call_args: [
        { name: "dest", type: "AccountIdLookup", value: { Id: dest } },
        { name: "value", type: "Balance", value: 1 },
      ],
    })
    await expect(
      assertRecipientsCleared(client, pay(ALICE), { own: [], isMainnet: true })
    ).rejects.toThrow(ADDRESS_TEXT.refused)
    await expect(
      assertRecipientsCleared(client, pay(SIGNED), { own: [], isMainnet: true })
    ).resolves.toBeUndefined()
  })
})

describe("public test keys", () => {
  // the list itself is checked against a fresh derivation in testKeys450.test.ts (Node)
  test("the stop screen names //Alice a public test key, in the strongest words", () => {
    render(
      <UnknownRecipientDrawer isOpen addresses={[ALICE]} onBack={() => {}} onContinue={() => {}} />
    )
    const warning = screen.getByTestId("test-key-warning")
    expect(warning.textContent).toContain("Public test key: funds sent here are lost")
    expect(warning.textContent).toContain(ADDRESS_TEXT.testKeyBody)
  })

  test("an ordinary unseen address gets the stop screen without that warning", () => {
    render(
      <UnknownRecipientDrawer isOpen addresses={[FUNDED]} onBack={() => {}} onContinue={() => {}} />
    )
    expect(screen.getByTestId("unknown-recipient")).toBeTruthy()
    expect(screen.queryByTestId("test-key-warning")).toBeNull()
  })
})
