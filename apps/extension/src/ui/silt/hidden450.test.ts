// SPDX-License-Identifier: GPL-3.0-or-later
// 4.5.0 diff 03c, W7 W45-5: a developer call's review shows characters that are invisible or
// reorder text (bidi, zero-width, tags…) as visible \u{…} escapes, so no value can be disguised.
import { expect, test } from "vitest"
import { type DecodedCall, describeDeveloperCall } from "./chain/describe"

test("W45-5: hidden and reordering characters are shown as visible escapes", () => {
  const sneaky = "pay\u202Eevil\u200Bx\u2066y\u2069\u{E0041}\u00AD\uFEFF\u0007"
  const d = describeDeveloperCall({
    call_index: "0x0000",
    call_module: "Commitments",
    call_function: "made_up",
    call_args: [{ name: "note\u200B", type: "Vec<u8>", value: sneaky }],
    call_hash: "0x00",
  } as DecodedCall)
  const shown = d.lines.map(([k, v]) => k + v).join("")
  for (const c of [
    "\u202E",
    "\u200B",
    "\u2066",
    "\u2069",
    "\u{E0041}",
    "\u00AD",
    "\uFEFF",
    "\u0007",
  ])
    expect(shown.includes(c), `U+${c.codePointAt(0)?.toString(16)}`).toBe(false)
  for (const e of [
    "\\u{202E}",
    "\\u{200B}",
    "\\u{2066}",
    "\\u{2069}",
    "\\u{E0041}",
    "\\u{00AD}",
    "\\u{FEFF}",
  ])
    expect(shown).toContain(e)
  expect(d.lines[0][0]).toBe("note\\u{200B} (Vec<u8>)")
})
