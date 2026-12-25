// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from "vitest"
import {
  afterPasswordRoute,
  defaultImportName,
  IMPORT_CHOICES,
  IMPORT_ROUTES,
  previewNotes,
  previewState,
} from "./importChoice"

test("two choices, recovery words first, each saying who it is for", () => {
  expect(IMPORT_CHOICES.map((c) => c.kind)).toEqual(["words", "mined"])
  expect(IMPORT_CHOICES.map((c) => c.title)).toEqual(["Recovery words", "Mining account"])
  for (const c of IMPORT_CHOICES) expect(c.who).toMatch(/^.+\.$/)
  // the miners' words, as on every other screen
  expect(IMPORT_CHOICES[1].who).toContain("Have SILT from mining?")
  expect(IMPORT_CHOICES[1].who).toContain("the first Silt chain")
})

test("the routes stay the ones 4.4.2 had", () => {
  expect(IMPORT_ROUTES).toEqual({
    words: "/accounts/add/mnemonic",
    mined: "/accounts/add/mined",
    watch: "/accounts/add/watched",
    keyFile: "/accounts/add/json?from=cli",
  })
})

test("onboarding goes straight to the form, not to the Add account menu", () => {
  expect(afterPasswordRoute("import")).toBe("/accounts/add/mnemonic?onboarded")
  expect(afterPasswordRoute("watch")).toBe("/accounts/add/watched?onboarded")
})

test("a name to start with, never one already taken", () => {
  expect(defaultImportName("words", [])).toBe("My account")
  expect(defaultImportName("mined", ["My account"])).toBe("Mining account")
  expect(defaultImportName("words", ["my account "])).toBe("My account 2")
  expect(defaultImportName("words", ["My account", "My account 2", "My account 3"])).toBe(
    "My account 4"
  )
  expect(defaultImportName("mined", ["Mining account", "My account"])).toBe("Mining account 2")
})

test("what the preview has found", () => {
  expect(previewState({ isLookingUp: true })).toBe("looking")
  expect(previewState({ isLookingUp: false })).toBe("unknown")
  expect(previewState({ isLookingUp: false, isUsed: true })).toBe("unknown")
  expect(previewState({ isLookingUp: false, isUsed: false, silt: 0n })).toBe("unused")
  expect(previewState({ isLookingUp: false, isUsed: true, silt: 0n })).toBe("empty")
  expect(previewState({ isLookingUp: false, isUsed: true, silt: 1n })).toBe("held")
})

test("the preview says what the number is and that nothing moves", () => {
  for (const kind of ["words", "mined"] as const)
    for (const state of ["looking", "unknown", "unused", "empty", "held"] as const) {
      const notes = previewNotes(kind, state)
      expect(notes[0]).toContain("read from the network just now")
      expect(notes[1]).toBe("Importing only adds its key to this wallet. Nothing is sent or moved.")
    }
})

test("with nothing there, it points to the other way in, and only then", () => {
  expect(previewNotes("words", "unused")[2]).toMatch(/Choose Mining account above\.$/)
  expect(previewNotes("words", "empty")[2]).toMatch(/Choose Mining account above\.$/)
  expect(previewNotes("mined", "unused")[2]).toMatch(/choose Recovery words above\.$/)
  for (const state of ["looking", "unknown", "held"] as const) {
    expect(previewNotes("words", state)).toHaveLength(2)
    expect(previewNotes("mined", state)).toHaveLength(2)
  }
})

test("no old product names and no 'before launch' in the new text", () => {
  const all = [
    ...IMPORT_CHOICES.flatMap((c) => [c.title, c.who]),
    ...(["words", "mined"] as const).flatMap((k) => previewNotes(k, "unused")),
  ].join(" ")
  expect(all).not.toMatch(/Talisman|Bittensor|v1|v2|3\.x|before launch|silt_/i)
})
