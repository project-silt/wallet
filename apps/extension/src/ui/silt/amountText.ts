// SPDX-License-Identifier: GPL-3.0-or-later
// One rule for every amount field, typed or pasted (BH-2, W7's rule, Dec 22): digits with at most
// one point. Anything else (a comma, a space, "1e3", a sign, a letter) is refused with a message
// that stays on screen, and the text stays as typed. No character is ever dropped or removed, and
// a comma is never read as a point: "0,5" is not 5 and not 0.5, it is refused.

/** What the field says when the text isn't digits and one point: Siltapp's words (W4, BH-1). */
export const AMOUNT_HELP = "Use digits and one point only, like 0.5. No commas, spaces or signs."

/** What it says past the token's decimals. */
export const AMOUNT_DECIMALS = "At most {{decimals}} digits after the point."

const AMOUNT = /^\d*\.?\d*$/

/**
 * What is wrong with an amount as typed, as a message and the values in it; undefined when it is
 * fine or empty. "." alone is fine while typing; it stands for no amount yet.
 */
export const amountTextProblem = (
  text: string,
  decimals = 9
): { message: string; values?: Record<string, number> } | undefined => {
  if (!AMOUNT.test(text)) return { message: AMOUNT_HELP }
  const frac = text.split(".")[1] ?? ""
  if (frac.length > decimals) return { message: AMOUNT_DECIMALS, values: { decimals } }
  return undefined
}

/** An amount the rule accepts and that holds a digit, so it stands for a number. */
export const isAmountText = (text: string, decimals = 9) =>
  !amountTextProblem(text, decimals) && /\d/.test(text)
