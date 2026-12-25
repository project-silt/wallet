// SPDX-License-Identifier: GPL-3.0-or-later

import { compact } from "@ui/silt/format"
import type { FC } from "react"

/** A block every 3 seconds. */
const BLOCKS_PER_DAY = 28_800n

/**
 * Alpha a subnet mints per day, from what it mints per block (in grains): the number only, as
 * siltapp, since the heading says what it is (Lee, Dec 15).
 */
export const EmissionPerDay: FC<{ emission: bigint | undefined }> = ({ emission }) =>
  compact(emission === undefined ? undefined : emission * BLOCKS_PER_DAY)
