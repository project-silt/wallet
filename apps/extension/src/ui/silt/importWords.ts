// SPDX-License-Identifier: GPL-3.0-or-later
// What the import form says about recovery words while they are typed (4.4.3, Lee): no error while
// someone is still typing. A count instead; a finished word that isn't on the list, named in a
// neutral tone; and "don't add up" only once 12 or 24 words are there and the typing has stopped.
import { wordlist } from "@scure/bip39/wordlists/english.js"

const WORDS = new Set(wordlist)

export const NOT_A_WORD = "'{{word}}' isn't a recovery word. Check the spelling."
export const NOT_A_SET = "These words don't add up to a valid set. Check the spelling and order."
export const COUNT = "{{count}} of {{of}} words"

export type WordsState = {
  /** the words typed so far */
  count: number
  /** 12 until there are more than 12, then 24 */
  of: 12 | 24
  /** a finished word that isn't on the list, the first one */
  unknown?: string
  /** whether to check the whole set: 12 or 24 words, every finished word known, typing done */
  checkSet: boolean
}

/**
 * `settled`: the person stopped typing or left the field. A word is finished once something
 * follows it; the last word is finished when a space follows it or the typing has settled. At 12
 * words a space doesn't settle it: the person may be going on to 24.
 */
export function wordsState(raw: string, settled: boolean): WordsState {
  const words = raw.toLowerCase().split(/\s+/).filter(Boolean)
  const count = words.length
  const spaced = /\s$/.test(raw)
  const finished = spaced || settled ? words : words.slice(0, -1)
  const unknown = finished.find((w) => !WORDS.has(w))
  const lastDone = count === 24 ? spaced || settled : settled
  return {
    count,
    of: count > 12 ? 24 : 12,
    unknown,
    checkSet: (count === 12 || count === 24) && !unknown && lastDone,
  }
}
