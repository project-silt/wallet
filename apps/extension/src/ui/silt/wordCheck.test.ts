import { describe, expect, it } from "vitest"

import {
  canUndo,
  isComplete,
  isUsed,
  nextSlot,
  pickWord,
  removeSlot,
  startCheck,
  undoLast,
} from "./wordCheck"

// the words in order, and the offered list (sorted, with a decoy and a repeated word)
const words = ["cat", "ant", "dog", "ant"]
const offered = ["ant", "ant", "bee", "cat", "dog"]
const pick = (s: ReturnType<typeof startCheck>, ...options: number[]) =>
  options.reduce((acc, o) => pickWord(acc, o, words, offered), s)

describe("the recovery-word check", () => {
  it("places only the right word, in order, and completes", () => {
    let s = pick(startCheck(4), 3, 0, 4)
    expect(s.slots).toEqual([3, 0, 4, null])
    expect(isComplete(s)).toBe(false)
    s = pick(s, 1)
    expect(isComplete(s)).toBe(true)
  })

  it("shows a wrong word without counting it", () => {
    const s = pick(startCheck(4), 2)
    expect(s.wrong).toEqual({ slot: 0, option: 2 })
    expect(s.slots).toEqual([null, null, null, null])
    expect(isUsed(s, 2)).toBe(true)
    expect(isComplete(s)).toBe(false)
    // the right word replaces it
    const t = pick(s, 3)
    expect(t.wrong).toBeUndefined()
    expect(t.slots[0]).toBe(3)
  })

  it("never places the same offered word twice", () => {
    const s = pick(startCheck(4), 3, 0, 4, 0)
    expect(s.slots).toEqual([3, 0, 4, null])
    expect(s.wrong).toBeUndefined()
  })

  it("tapping a placed word empties its slot, and that slot is filled next", () => {
    let s = pick(startCheck(4), 3, 0, 4)
    s = removeSlot(s, 1)
    expect(s.slots).toEqual([3, null, 4, null])
    expect(nextSlot(s)).toBe(1)
    expect(isUsed(s, 0)).toBe(false)
    // the word for slot 2 is dog, already placed, so only "ant" fits slot 1
    s = pick(s, 4)
    expect(s.slots).toEqual([3, null, 4, null])
    s = pick(s, 1)
    expect(s.slots).toEqual([3, 1, 4, null])
    expect(isComplete(pick(s, 0))).toBe(true)
  })

  it("tapping the wrong word takes it out", () => {
    const s = removeSlot(pick(startCheck(4), 3, 2), 1)
    expect(s.wrong).toBeUndefined()
    expect(s.slots).toEqual([3, null, null, null])
  })

  it("Undo takes out the wrong word first, then the last word placed", () => {
    let s = pick(startCheck(4), 3, 0, 2)
    expect(canUndo(s)).toBe(true)
    s = undoLast(s)
    expect(s.wrong).toBeUndefined()
    expect(s.slots).toEqual([3, 0, null, null])
    s = undoLast(s)
    expect(s.slots).toEqual([3, null, null, null])
    s = undoLast(s)
    expect(s.slots).toEqual([null, null, null, null])
    expect(canUndo(s)).toBe(false)
    expect(undoLast(s)).toBe(s)
  })

  it("Undo after a tap takes out the last word still placed", () => {
    let s = pick(startCheck(4), 3, 0, 4)
    s = removeSlot(s, 2)
    s = undoLast(s)
    expect(s.slots).toEqual([3, null, null, null])
  })

  it("tapping an empty slot changes nothing", () => {
    const s = pick(startCheck(4), 3)
    expect(removeSlot(s, 2)).toBe(s)
  })
})
