import type { BondOption } from "@ui/domains/Staking/hooks/bittensor/types"

export type ValidatorSortValue = "name" | "totalStaked" | "dailyYield"

const compareName = (a: BondOption, b: BondOption) => {
  if (a.name && !b.name) return -1
  if (!a.name && b.name) return 1
  return (a.name || a.hotkey).localeCompare(b.name || b.hotkey)
}

export const sortValidatorOptions = (
  data: BondOption[],
  sortBy: ValidatorSortValue
): BondOption[] => {
  return data.concat().sort((a, b) => {
    if (sortBy === "name") return compareName(a, b)
    if (sortBy === "dailyYield" && (a.dailyYield ?? -1) !== (b.dailyYield ?? -1))
      return (b.dailyYield ?? -1) - (a.dailyYield ?? -1)

    if (a.totalStaked > b.totalStaked) return -1
    if (a.totalStaked < b.totalStaked) return 1

    return compareName(a, b)
  })
}
