// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, test } from "vitest"
import { isAllowedOrigin, isDappCall, toCodecArgs, toPageJson } from "./siltDapp"

describe("dApp protocol checks", () => {
  test("allow-list", () => {
    for (const o of ["https://siltapp.io", "https://testnet.siltapp.io"])
      expect(isAllowedOrigin(o), o).toBe(true)
    for (const o of [
      "http://siltapp.io",
      "https://evil.siltapp.io",
      // holds recordings, so it needs no wallet (audit WB-8)
      "https://localnet.siltapp.io",
      "https://siltapp.io.evil.com",
      "https://siltapp.io:8443",
      "http://127.0.0.1.evil.com",
      "http://localhost.evil.com:80",
      "https://localhost",
      // local development sites: only in builds made with WXT_SILT_LOCAL_SITES=1 (audit W-M2)
      "http://127.0.0.1:5173",
      "http://localhost",
      "null",
      "",
    ])
      expect(isAllowedOrigin(o), o).toBe(false)
  })

  test("call allow-list", () => {
    expect(isDappCall({ pallet: "Staking", method: "bond", args: {} })).toBe(true)
    expect(isDappCall({ pallet: "AutoBuy", method: "set_plan", args: { plan: [] } })).toBe(false)
    // 4.5.0 tier 1 lets sites ask for transfer_keep_alive and transfer_allow_death; the rest of
    // Balances stays out
    expect(isDappCall({ pallet: "Balances", method: "transfer_all", args: {} })).toBe(false)
    expect(isDappCall({ pallet: "SubtensorModule", method: "transfer_alpha", args: {} })).toBe(
      false
    )
    expect(isDappCall({ pallet: "Utility", method: "batch", args: {} })).toBe(false)
    expect(isDappCall({ pallet: "Staking", method: "bond", args: [] as never })).toBe(false)
    expect(isDappCall({ pallet: "constructor", method: "name", args: {} })).toBe(false)
    expect(isDappCall({ pallet: "Staking", method: "toString", args: {} })).toBe(false)
  })

  test("decimal strings become integers, nothing else changes", () => {
    expect(
      toCodecArgs({
        value: "18446744073709551615",
        payee: { Account: "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY" },
        plan: [[2, 25]],
        side: "Buy",
        price: { n: 1, d: 20 },
        stake_to: null,
      })
    ).toEqual({
      value: 18446744073709551615n,
      payee: { Account: "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY" },
      plan: [[2, 25]],
      side: "Buy",
      price: { n: 1, d: 20 },
      stake_to: null,
    })
  })

  test("events become JSON", () => {
    expect(toPageJson({ amount: 5n, who: "5Grw", raw: new Uint8Array([1, 255]) })).toEqual({
      amount: "5",
      who: "5Grw",
      raw: "0x01ff",
    })
  })
})
