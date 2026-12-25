/**
 * Whether the stake form may choose a validator by itself (one you already stake with, else the
 * one with the most stake): only when staking, before anything is chosen, and never again once
 * the person chose one or unselected it (W7, F-4).
 */
export const mayPickValidator = (s: {
  stakeDirection: string
  hotkey: string | null
  hotkeyChosen?: boolean
  holding: boolean
}) => s.stakeDirection === "bond" && !s.hotkey && !s.hotkeyChosen && s.holding
