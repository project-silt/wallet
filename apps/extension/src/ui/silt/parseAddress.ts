// SPDX-License-Identifier: GPL-3.0-or-later
import { loadSiltCore } from "@common/siltCore"
import { classifyInput, type RecipientCore } from "./chain/recipients"

/** Reads a typed SS58 or silt_ address. Throws a plain message for anything else. */
export const parseAddress = async (input: string) =>
  classifyInput((await loadSiltCore()) as unknown as RecipientCore, input)
