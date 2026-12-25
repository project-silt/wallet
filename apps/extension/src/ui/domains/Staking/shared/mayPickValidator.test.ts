import { expect, test } from "vitest"
import { mayPickValidator } from "./mayPickValidator"

const base = { stakeDirection: "bond", hotkey: null, holding: true }

test("the form picks a validator only before the person has chosen", () => {
  expect(mayPickValidator(base)).toBe(true)
  expect(mayPickValidator({ ...base, hotkey: "5Abc" })).toBe(false)
  expect(mayPickValidator({ ...base, stakeDirection: "unbond" })).toBe(false)
  expect(mayPickValidator({ ...base, holding: false })).toBe(false)
})

test("an unselected validator stays unselected (W7, F-4)", () => {
  expect(mayPickValidator({ ...base, hotkey: "", hotkeyChosen: true })).toBe(false)
})
