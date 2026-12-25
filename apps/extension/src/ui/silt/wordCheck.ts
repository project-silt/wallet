// The recovery-word check (Mnemonic/Verify.tsx): which offered word sits in which slot. A word goes
// into the first empty slot only if it is that slot's word; a wrong one is shown there in orange
// and never counts. A placed word can be taken out again by tapping it, and Undo takes out the
// last one placed, so a mistake never means starting over. Only screen state: nothing is stored.

export type WordCheck = {
  /** for each slot, the index of the offered word in it, or null while empty */
  slots: (number | null)[]
  /** the filled slots, in the order their words were placed */
  order: number[]
  /** a wrong word shown in the slot it was offered for */
  wrong?: { slot: number; option: number }
}

export const startCheck = (count: number): WordCheck => ({
  slots: Array.from({ length: count }, () => null),
  order: [],
})

/** The slot the next word goes into, or -1 when all are filled. */
export const nextSlot = (s: WordCheck) => s.slots.indexOf(null)

export const isUsed = (s: WordCheck, option: number) =>
  s.slots.includes(option) || s.wrong?.option === option

export const isComplete = (s: WordCheck) => s.slots.length > 0 && nextSlot(s) === -1

export const pickWord = (
  s: WordCheck,
  option: number,
  words: string[],
  offered: string[]
): WordCheck => {
  const slot = nextSlot(s)
  if (slot === -1 || s.slots.includes(option) || offered[option] === undefined) return s
  if (offered[option] !== words[slot]) return { ...s, wrong: { slot, option } }
  const slots = [...s.slots]
  slots[slot] = option
  return { slots, order: [...s.order, slot] }
}

/** Tapping a slot: its word, right or wrong, comes out and the slot is empty again. */
export const removeSlot = (s: WordCheck, slot: number): WordCheck => {
  if (s.wrong?.slot === slot) return { slots: s.slots, order: s.order }
  if (s.slots[slot] === null || s.slots[slot] === undefined) return s
  const slots = [...s.slots]
  slots[slot] = null
  return { slots, order: s.order.filter((o) => o !== slot) }
}

/** Undo: the wrong word if one is shown, otherwise the last word placed. */
export const undoLast = (s: WordCheck): WordCheck => {
  if (s.wrong) return { slots: s.slots, order: s.order }
  const last = s.order.at(-1)
  return last === undefined ? s : removeSlot(s, last)
}

export const canUndo = (s: WordCheck) => !!s.wrong || s.order.length > 0
