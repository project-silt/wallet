// SPDX-License-Identifier: GPL-3.0-or-later
// The import screen's choice (4.4.3, Lee Dec 19: "fewer steps, a clear choice between recovery
// words and a mining account, the balance preview explained"). The same 24 words open two
// accounts at two addresses: the usual one, and the mining account of the first Silt chain. The
// wallet never guesses which is meant (Lee, Dec 13): the person picks, and the preview says
// what it found and where else to look.

export type ImportKind = "words" | "mined"

export const IMPORT_ROUTES: Record<ImportKind | "watch" | "keyFile", string> = {
  words: "/accounts/add/mnemonic",
  mined: "/accounts/add/mined",
  watch: "/accounts/add/watched",
  keyFile: "/accounts/add/json?from=cli",
}

/** The two choices, each with who it is for, in one sentence. */
export const IMPORT_CHOICES: { kind: ImportKind; title: string; who: string }[] = [
  {
    kind: "words",
    title: "Recovery words",
    who: "For an account made in Silt Wallet: the 24 words you wrote down.",
  },
  {
    kind: "mined",
    title: "Mining account",
    who: "Have SILT from mining? For the account you mined or held SILT with on the first Silt chain.",
  },
]

const BASE_NAME: Record<ImportKind, string> = { words: "My account", mined: "Mining account" }

/** A name the form starts with, so it is one field fewer: "My account", "My account 2", … */
export function defaultImportName(kind: ImportKind, taken: readonly string[]): string {
  const base = BASE_NAME[kind]
  const names = new Set(taken.map((n) => n.trim().toLowerCase()))
  if (!names.has(base.toLowerCase())) return base
  for (let i = 2; ; i++) if (!names.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`
}

/** What the preview has found about the account the words open. */
export type PreviewState = "looking" | "unknown" | "unused" | "empty" | "held"

export function previewState(p: {
  isUsed?: boolean
  silt?: bigint
  isLookingUp: boolean
}): PreviewState {
  if (p.isUsed === undefined || p.silt === undefined) return p.isLookingUp ? "looking" : "unknown"
  if (!p.isUsed) return "unused"
  return p.silt > 0n ? "held" : "empty"
}

/**
 * The plain-words lines under the preview: what the number is, and, when nothing is there,
 * where else the person may look. Texts are i18n keys; `{{network}}` is filled in.
 */
export function previewNotes(kind: ImportKind, state: PreviewState): string[] {
  const notes = [
    kind === "mined"
      ? "This is the mining account these words open, and what it holds on {{network}}, read from the network just now."
      : "This is the account these words open, and what it holds on {{network}}, read from the network just now.",
    "Importing only adds its key to this wallet. Nothing is sent or moved.",
  ]
  if (state === "unused" || state === "empty")
    notes.push(
      kind === "mined"
        ? "Nothing here? If you made these words in Silt Wallet, choose Recovery words above."
        : "Expected SILT here? SILT you mined is in your mining account, which the same words open at another address. Choose Mining account above."
    )
  return notes
}

/** Onboarding: after the password, straight to the screen of the choice made on Welcome. */
export function afterPasswordRoute(method: "import" | "watch"): string {
  return method === "import"
    ? `${IMPORT_ROUTES.words}?onboarded`
    : `${IMPORT_ROUTES.watch}?onboarded`
}
