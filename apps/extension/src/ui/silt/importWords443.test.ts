import { describe, expect, test } from "vitest"
import { wordsState } from "./importWords"

const W = "abandon"
describe("4.4.3: the import form's words while typing", () => {
  test("a count, never an error, while words are typed", () => {
    expect(wordsState("aban", false)).toEqual({
      count: 1,
      of: 12,
      unknown: undefined,
      checkSet: false,
    })
    expect(wordsState(`${W} ${W} `, false).count).toBe(2)
    expect(wordsState(`${W} `.repeat(13), false).of).toBe(24)
  })
  test("a finished word not on the list is named; one being typed isn't", () => {
    expect(wordsState(`${W} abandn `, false).unknown).toBe("abandn")
    expect(wordsState(`${W} abandn`, false).unknown).toBeUndefined()
    expect(wordsState(`${W} abandn`, true).unknown).toBe("abandn")
  })
  test("the set is checked at 24 once the last word is finished or the typing stops", () => {
    const words = `${`${W} `.repeat(23)}art`
    expect(wordsState(words, false).checkSet).toBe(false)
    expect(wordsState(`${words} `, false).checkSet).toBe(true)
    expect(wordsState(words, true).checkSet).toBe(true)
  })
  test("at 12 only when the typing stops: the person may go on to 24", () => {
    const words = `${W} `.repeat(12)
    expect(wordsState(words, false).checkSet).toBe(false)
    expect(wordsState(words, true).checkSet).toBe(true)
  })
  test("never with an unknown word, nor at other counts", () => {
    expect(wordsState(`${`${W} `.repeat(23)}zzz `, true).checkSet).toBe(false)
    expect(wordsState(`${W} `.repeat(13), true).checkSet).toBe(false)
  })
})
