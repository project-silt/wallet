import { type DotNetworkId, subDTaoTokenId } from "@talismn/chaindata-provider"
import { ScrollContainer } from "@ui/components/ScrollContainer"
import { SearchInputControlled } from "@ui/components/SearchInputControlled"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import {
  ValidatorRowSkeleton,
  ValidatorRows,
  ValidatorSortMethodButton,
} from "@ui/domains/Staking/Bittensor/components/ValidatorPicker"
import {
  sortValidatorOptions,
  type ValidatorSortValue,
} from "@ui/domains/Staking/Bittensor/utils/validatorSorting"
import type { BondOption as BondOptionType } from "@ui/domains/Staking/hooks/bittensor/types"
import { useCombinedBittensorValidatorsData } from "@ui/domains/Staking/hooks/bittensor/useCombinedBittensorValidatorsData"
import { cn } from "@ui/util/cn"
import {
  type FC,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react"
import { useTranslation } from "react-i18next"

export const BittensorValidatorPicker: FC<{
  networkId: DotNetworkId
  netuid: number
  hotkey: string | null
  /** say which hotkey is the subnet owner's (not on the subnet's trading page) */
  showOwner?: boolean
  onSelect: (hotkey: string) => void
}> = ({ networkId, netuid, hotkey, showOwner = true, onSelect }) => {
  const { t } = useTranslation()
  const { combinedValidatorsData, isLoading, isError } = useCombinedBittensorValidatorsData(netuid)

  const [sortMethod, setSortMethod] = useState<ValidatorSortValue>("totalStaked")
  const [rawSearch, setSearch] = useState<string>("")
  const search = useDeferredValue(rawSearch)

  const [sortedValidators, setSortedValidators] = useState<BondOptionType[]>(() =>
    sortValidatorOptions(combinedValidatorsData, sortMethod)
  )

  const scrollContainerRef = useRef<HTMLDivElement>(null)

  const displayedValidators = useMemo(() => {
    const lowerSearch = search.toLowerCase()
    return sortedValidators.filter(
      (delegate) =>
        delegate.name.toLowerCase().includes(lowerSearch) ||
        delegate.hotkey.toLowerCase().includes(lowerSearch)
    )
  }, [sortedValidators, search])

  const tokenId = useMemo(() => subDTaoTokenId(networkId, netuid), [networkId, netuid])

  const [, startTransition] = useTransition()

  useEffect(() => {
    startTransition(() => {
      setSortedValidators(sortValidatorOptions(combinedValidatorsData, sortMethod))
    })
  }, [combinedValidatorsData, sortMethod])

  // Reset scroll to top when sort method or search changes
  // biome-ignore lint/correctness/useExhaustiveDependencies: legacy
  useEffect(() => {
    scrollContainerRef.current?.scrollTo(0, 0)
  }, [sortMethod, search])

  return (
    <div className="flex size-full flex-col gap-8 overflow-hidden">
      <div className="flex items-center gap-4 px-12">
        <div className="min-w-0 grow">
          <SearchInputControlled
            containerClassName={cn(
              "h-[2.25rem] shrink-0 grow rounded-sm border border-field bg-field! px-4! text-sm ring-transparent focus-within:border-grey-700",
              "[&>button>svg]:size-10 [&>input]:text-sm [&>svg]:size-8"
            )}
            placeholder={t("Search validators")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch("")}
            autoFocus
          />
        </div>
        <ValidatorSortMethodButton method={sortMethod} onChange={setSortMethod} />
      </div>
      <div className="flex w-full grow flex-col gap-2 overflow-hidden">
        <div className="flex justify-between pr-12 pl-15 text-body-secondary text-sm">
          <div>{t("Validator")}</div>
          {combinedValidatorsData.some((v) => v.dailyYield !== undefined) && (
            <Tooltip>
              <TooltipTrigger className="cursor-help underline decoration-dotted underline-offset-4">
                {t("Daily yield")}
              </TooltipTrigger>
              <TooltipContent className="max-w-[min(92vw,30rem)]">
                {t(
                  "What staking here paid in a day at the subnet's last payout, after the validator's take. It is paid in the subnet's token, changes with every payout and isn't a promise."
                )}
              </TooltipContent>
            </Tooltip>
          )}
        </div>
        <ScrollContainer
          ref={scrollContainerRef}
          className="w-full grow"
          innerClassName="flex flex-col w-full bg-black-secondary"
        >
          {isLoading ? (
            Array(10)
              .fill(null)
              .map((_, i) => {
                // biome-ignore lint/suspicious/noArrayIndexKey: legacy
                return <ValidatorRowSkeleton key={i} />
              })
          ) : (
            <ValidatorRows
              tokenId={tokenId}
              validators={displayedValidators}
              selectedHotkey={hotkey}
              isLoading={isLoading}
              showOwner={showOwner}
              // choosing the selected one again unselects it: the tokens stay unstaked (Lee, 4.4)
              onSelect={(h: string) => onSelect(h === hotkey ? "" : h)}
            />
          )}
          {!isLoading && !isError && !combinedValidatorsData.length && (
            <div className="flex h-full items-center justify-center text-body-secondary">
              {t("No hotkey is registered on this subnet")}
            </div>
          )}
          {isError && (
            <div className="flex h-full items-center justify-center text-alert-error">
              {t("Unable to fetch validators")}
            </div>
          )}
        </ScrollContainer>
      </div>
    </div>
  )
}
