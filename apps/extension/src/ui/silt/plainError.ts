// SPDX-License-Identifier: GPL-3.0-or-later
/** Chain errors a user can meet, in plain words. */
const PLAIN_ERRORS: Record<string, string> = {
  SubnetRegistrationCooldown:
    "another subnet was registered less than a day ago, and only one a day is allowed",
  SubnetRegistrationNotOpen: "subnet registration isn't open yet",
  CannotAffordLockCost: "there isn't enough free SILT to pay for the subnet",
  // the node's own words for a fee the account can't pay
  "Inability to pay some fees":
    "Not enough free SILT to pay the fee. Lower the amount or add SILT, then try again.",
  AlreadyClaimed: "someone already paid out one of these rewards, so none were paid again",
}

export const plainError = (error = "") =>
  Object.entries(PLAIN_ERRORS).find(([name]) => error.includes(name))?.[1] ?? error
