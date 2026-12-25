import type { Balances } from "@talismn/balances"
import { isTokenOfType, type SubDTaoToken } from "@talismn/chaindata-provider"
import { uniq } from "lodash-es"
import { useMemo } from "react"

/** The subnet this page is about, if it is about one. */
export const useBalancesNetuid = (balances: Balances) =>
  useMemo(() => {
    const netuids = uniq(
      balances.each
        .map((b) => b.token)
        .filter((t): t is SubDTaoToken => isTokenOfType(t, "substrate-dtao"))
        .map((t) => t.netuid)
    )
    return netuids.length === 1 ? netuids[0] : undefined
  }, [balances])
