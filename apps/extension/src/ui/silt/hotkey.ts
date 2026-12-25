// SPDX-License-Identifier: GPL-3.0-or-later
// The owner hotkey of a subnet (4.4.3, Lee Dec 18 2026): a hotkey runs on a server, so the
// account that pays and owns is never its own hotkey. Used by Register a subnet and by the review
// of a site's register_network.

/** Lee's words (Dec 18 2026): the owner hotkey runs on a server, so it is never the main account. */
export const HOTKEY_TEXT = {
  help: "The owner hotkey is the key that runs the subnet on a server. Use a separate account made only for this, never your main account.",
  same: "Use a separate hotkey. Your main account should never be the hotkey, because hotkeys run on servers.",
  create: "Create a hotkey",
  choose: "Choose the owner hotkey",
} as const

/** A name for a new hotkey account that no account has yet: "Subnet hotkey", then "… 2", …. */
export const hotkeyName = (taken: string[]) => {
  const base = "Subnet hotkey"
  if (!taken.includes(base)) return base
  let n = 2
  while (taken.includes(`${base} ${n}`)) n++
  return `${base} ${n}`
}

/** Why the owner hotkey can't be used, if it can't: the paying account itself. */
export const hotkeyProblem = (payer?: string, hotkey?: string) =>
  payer && hotkey && payer === hotkey ? HOTKEY_TEXT.same : undefined
