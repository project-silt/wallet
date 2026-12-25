// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, vi } from "vitest"
import type { SiltClient } from "./chain/client"
import type { StakingAccount } from "./chain/staking"

let account: Partial<StakingAccount> | null
vi.mock("./chain/staking", () => ({
  stakingChain: async () => ({ activeEra: 9, bondingDuration: 28 }),
  stakingAccount: async () => account,
}))
const standings = vi.fn(async (_: unknown, [to]: string[], { own }: { own: string[] }) => ({
  [to]: own.includes(to) ? "own" : "known",
}))
vi.mock("./chain/recipients", () => ({ standings }))
const { isDiverted, rewardsBackDraft, rewardsTo, stakingTerms } = await import("./payee")
const { rewardsToNobody } = await import("./rewardsElsewhere")

const read = (a: Partial<StakingAccount> | null) => {
  account = a
  return stakingTerms({} as SiltClient, "5me", { own: ["5me", "5mine"], isMainnet: true })
}
const to = (kind: string, address?: string) => ({ payee: { kind, account: address } })

test("WB-6: where rewards go, and when that is worth a warning", async () => {
  const cases: [Partial<StakingAccount>, object, boolean][] = [
    [to("Staked"), { kind: "stake" }, false],
    [to("Stash"), { kind: "free" }, false],
    [to("None"), { kind: "nobody" }, true],
    [to("Account", "5mine"), { kind: "own", account: "5mine" }, false],
    [to("Account", "5other"), { kind: "elsewhere", account: "5other" }, true],
    // never called fine when it can't be read
    [{ payee: null }, { kind: "unreadable" }, false],
    [to("Account"), { kind: "unreadable" }, false],
    [to("SomethingNew"), { kind: "unreadable" }, false],
  ]
  for (const [a, rewards, diverted] of cases) {
    const terms = await read(a)
    expect(terms?.rewards).toEqual(rewards)
    expect(isDiverted(terms?.rewards)).toBe(diverted)
  }
  expect(await read(null)).toBeNull()
})

test("WA-1: an account of the wallet's own that mainnet didn't carry over isn't own here", () => {
  for (const standing of ["lost", "unchecked", "known", "unknown"] as const)
    expect(rewardsTo({ kind: "Account", account: "5old" }, { "5old": standing }).kind).toBe(
      "elsewhere"
    )
})

test("the way back pays them to the stake", () => {
  expect(rewardsBackDraft("5me", "0xa")).toMatchObject({
    address: "5me",
    genesis: "0xa",
    call: { pallet: "Staking", name: "set_payee", params: { payee: "Staked" } },
  })
})

test("WB-10: unstaking waits for a validator, and for nobody else", async () => {
  expect((await read({ ...to("Staked"), slowUnbond: true }))?.waits).toBe(28)
  expect((await read({ ...to("Staked"), slowUnbond: false }))?.waits).toBeUndefined()
})

test("WB-11: a site that asks to pay rewards to nobody", () => {
  expect(rewardsToNobody("Staking", "set_payee", { payee: "None" })).toBe(true)
  expect(rewardsToNobody("Staking", "bond", { payee: { None: null } })).toBe(true)
  expect(rewardsToNobody("Staking", "set_payee", { payee: "Staked" })).toBe(false)
  expect(rewardsToNobody("Staking", "set_payee", { payee: { Account: "5x" } })).toBe(false)
  expect(rewardsToNobody("Staking", "chill", {})).toBe(false)
})
