// SPDX-License-Identifier: GPL-3.0-or-later
// 4.4.3 (f): a subnet's owner hotkey is never the paying account, in Lee's words (Dec 18 2026).
import { describe, expect, test } from "vitest"
import { HOTKEY_TEXT, hotkeyName, hotkeyProblem } from "./hotkey"

describe("4.4.3: the owner hotkey", () => {
  test("Lee's exact words", () => {
    expect(HOTKEY_TEXT.same).toBe(
      "Use a separate hotkey. Your main account should never be the hotkey, because hotkeys run on servers."
    )
    expect(HOTKEY_TEXT.help).toBe(
      "The owner hotkey is the key that runs the subnet on a server. Use a separate account made only for this, never your main account."
    )
    expect(HOTKEY_TEXT.create).toBe("Create a hotkey")
  })

  test("the paying account itself is refused; another account, or none yet, is not", () => {
    expect(hotkeyProblem("5Pay", "5Pay")).toBe(HOTKEY_TEXT.same)
    expect(hotkeyProblem("5Pay", "5Hot")).toBeUndefined()
    expect(hotkeyProblem("5Pay", undefined)).toBeUndefined()
    expect(hotkeyProblem(undefined, "5Hot")).toBeUndefined()
  })

  test("a new hotkey account gets a name no account has", () => {
    expect(hotkeyName([])).toBe("Subnet hotkey")
    expect(hotkeyName(["Main", "Subnet hotkey"])).toBe("Subnet hotkey 2")
    expect(hotkeyName(["Subnet hotkey", "Subnet hotkey 2"])).toBe("Subnet hotkey 3")
  })
})
