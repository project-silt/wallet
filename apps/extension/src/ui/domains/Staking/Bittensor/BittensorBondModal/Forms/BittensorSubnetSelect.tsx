import { subDTaoTokenId, subNativeTokenId } from "@talismn/chaindata-provider"
import { ToolbarSortIcon } from "@talismn/icons"
import { useVirtualizer } from "@tanstack/react-virtual"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuOptionItem,
  ContextMenuTrigger,
} from "@ui/components/ContextMenu"
import { ScrollContainer, useScrollContainer } from "@ui/components/ScrollContainer"
import { SearchInputControlled } from "@ui/components/SearchInputControlled"
import { SubnetTokenName } from "@ui/domains/Asset/TokenDisplaySymbol"
import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import type { SubnetData } from "@ui/domains/Staking/hooks/bittensor/dTao/types"
import { useCombinedSubnetData } from "@ui/domains/Staking/hooks/bittensor/dTao/useCombinedSubnetData"
import { EmissionPerDay } from "@ui/domains/TaoDashboard/shared/EmissionPerDay"
import { useToken } from "@ui/state/chaindata"
import { cn } from "@ui/util/cn"
import {
  type FC,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react"
import { useTranslation } from "react-i18next"
import { BittensorStakingModalHeader } from "../../components/BittensorModalHeader"
import { BittensorModalLayout } from "../../components/BittensorModalLayout"
import { useBittensorBondModal } from "../../hooks/useBittensorBondModal"
import { useBittensorBondWizard } from "../../hooks/useBittensorBondWizard"
import { normalizeGreek } from "../../utils/normalizeGreek"
import { BittensorAlphaPrice } from "../BittensorAlphaPrice"

type SortValue = "netuid" | "price" | "emission"

const sortSubnetOptions = (data: SubnetData[], sortBy: SortValue): SubnetData[] =>
  data.concat().sort((a, b) => {
    if (sortBy === "netuid") return a.netuid - b.netuid
    // highest first, unknown last
    return Number(b[sortBy] ?? -1) - Number(a[sortBy] ?? -1)
  })

export const BittensorSubnetSelect = () => {
  const { t } = useTranslation()
  const { setStep, setNetuid, netuid, networkId } = useBittensorBondWizard()
  const { close } = useBittensorBondModal()
  const [sortMethod, setSortMethod] = useState<SortValue>("netuid") // netuid doesnt cause flickering
  const [search, setSearch] = useState<string>("")
  const deferredSearch = useDeferredValue(search)

  const { subnetData, isListLoading, isListError } = useCombinedSubnetData(networkId)

  const [sortedSubnets, setSortedSubnets] = useState<SubnetData[]>(() =>
    sortSubnetOptions(subnetData, sortMethod)
  )

  const scrollContainerRef = useRef<HTMLDivElement>(null)

  const displayedSubnets = useMemo(() => {
    const lowerSearch = normalizeGreek(deferredSearch.toLowerCase())
    return sortedSubnets.filter((subnet) => {
      const { netuid, name, symbol } = subnet
      const subnetName = normalizeGreek(`${netuid} ${name} ${symbol}`.toLowerCase())
      return subnetName.includes(lowerSearch)
    })
  }, [deferredSearch, sortedSubnets])

  const handleSubmit = useCallback(
    (netuid: number) => {
      setNetuid(netuid)
      setStep("form")
    },
    [setNetuid, setStep]
  )

  const [, startTransition] = useTransition()

  useEffect(() => {
    startTransition(() => {
      setSortedSubnets(sortSubnetOptions(subnetData, sortMethod))
    })
  }, [sortMethod, subnetData])

  // Reset scroll to top when sort method or search changes
  // biome-ignore lint/correctness/useExhaustiveDependencies: legacy
  useEffect(() => {
    scrollContainerRef.current?.scrollTo(0, 0)
  }, [sortMethod, deferredSearch])

  return (
    <BittensorModalLayout
      header={
        <BittensorStakingModalHeader
          title={t("Select subnet")}
          onBackClick={() => (netuid === null ? close() : setStep("form"))}
          onCloseModal={close}
          withClose
        />
      }
    >
      <div className="flex size-full flex-col gap-8 overflow-hidden">
        <div className="flex items-center gap-4 px-12">
          <div className="grow">
            <SearchInputControlled
              containerClassName={cn(
                "h-[2.25rem] shrink-0 grow rounded-sm border border-field bg-field! px-4! text-sm ring-transparent focus-within:border-grey-700",
                "[&>button>svg]:size-10 [&>input]:text-sm [&>svg]:size-8"
              )}
              placeholder={t("Search subnets")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch("")}
              autoFocus
            />
          </div>
          <SortMethodButton method={sortMethod} onChange={(method) => setSortMethod(method)} />
        </div>

        <div className="flex w-full grow flex-col gap-2 overflow-hidden">
          <div className="flex justify-between pr-12 pl-15 text-body-secondary text-sm">
            <div>{t("Name")}</div>
            <div>{t("Issued per day / price")}</div>
          </div>
          <ScrollContainer
            ref={scrollContainerRef}
            className="w-full grow"
            innerClassName="flex flex-col w-full bg-black-secondary"
          >
            {isListError && (
              <div className="p-12 text-alert-warn">{t("Unable to fetch subnets")}</div>
            )}
            {isListLoading && (
              <div className="animate-pulse p-12 text-body-secondary">
                {t("Reading the subnets")}
              </div>
            )}
            <SubnetRows
              networkId={networkId}
              subnets={displayedSubnets}
              selectedNetuid={netuid}
              onSelect={handleSubmit}
            />
          </ScrollContainer>
        </div>
      </div>
    </BittensorModalLayout>
  )
}

const SortMethodButton: FC<{
  method: SortValue
  onChange: (method: SortValue) => void
}> = ({ method, onChange }) => {
  const { t } = useTranslation()

  const sortMethods = useMemo<{ label: string; value: SortValue }[]>(
    () => [
      { label: t("Number"), value: "netuid" },
      { label: t("Price"), value: "price" },
      { label: t("Issued per day"), value: "emission" },
    ],
    [t]
  )

  const selected = useMemo(
    () => sortMethods.find((sortMethod) => sortMethod.value === method),
    [method, sortMethods]
  )

  return (
    <ContextMenu placement="bottom-end">
      <ContextMenuTrigger asChild>
        <button
          type="button"
          className="flex h-full items-center gap-4 text-nowrap rounded-sm border border-grey-850 bg-field px-[8px] py-[6px] text-body-secondary text-sm hover:bg-grey-800 hover:text-grey-300"
        >
          <div>{selected?.label}</div>
          <ToolbarSortIcon className="size-10" />
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        {sortMethods.map((sortMethod) => (
          <ContextMenuOptionItem
            key={sortMethod.value}
            label={t(sortMethod.label)}
            selected={sortMethod.value === method}
            onClick={() => onChange(sortMethod.value)}
          />
        ))}
      </ContextMenuContent>
    </ContextMenu>
  )
}

const SubnetRows: FC<{
  networkId: string
  subnets: SubnetData[]
  selectedNetuid?: number | null
  onSelect: (netuid: number) => void
}> = ({ networkId, subnets, selectedNetuid, onSelect }) => {
  const { ref: refContainer } = useScrollContainer()
  const ref = useRef<HTMLDivElement>(null)

  const virtualizer = useVirtualizer({
    count: subnets.length,
    estimateSize: () => 58,
    overscan: 5,
    getScrollElement: () => refContainer.current,
  })

  if (!subnets.length) return null

  return (
    <div ref={ref}>
      <div
        className="relative w-full"
        style={{
          height: `${virtualizer.getTotalSize()}px`,
        }}
      >
        {virtualizer.getVirtualItems().map((item) => {
          const subnet = subnets[item.index]
          if (!subnet) return null

          return (
            <div
              key={item.key}
              className="absolute top-0 left-0 w-full"
              style={{
                height: `${item.size}px`,
                transform: `translateY(${item.start}px)`,
              }}
              data-testid="token-picker-row"
            >
              <SubnetRow
                key={item.key}
                isSelected={subnet.netuid === selectedNetuid}
                option={subnet}
                networkId={networkId}
                onClick={() => onSelect(subnet.netuid)}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

const SubnetRow: FC<{
  networkId: string
  option: SubnetData
  isSelected?: boolean
  onClick: () => void
}> = ({ networkId, option, isSelected, onClick }) => {
  const { t } = useTranslation()
  const [taoTokenId, dtaoTokenId] = useMemo(
    () => [subNativeTokenId(networkId), subDTaoTokenId(networkId, option.netuid)] as const,
    [networkId, option.netuid]
  )
  const tokenAlpha = useToken(dtaoTokenId, "substrate-dtao")

  if (!tokenAlpha) return null

  return (
    <button
      type="button"
      key={option.netuid}
      onClick={onClick}
      className={cn(
        "flex h-14.5 w-full shrink-0 items-center gap-6 overflow-hidden px-12 pl-8 text-left hover:bg-grey-750 focus:bg-grey-700",
        "disabled:cursor-not-allowed disabled:opacity-50",
        isSelected && "bg-grey-800 text-body-secondary"
      )}
    >
      <TokenLogo tokenId={tokenAlpha.id} className="size-16 shrink-0" />
      <div className="flex h-full grow flex-col justify-center gap-2 overflow-hidden text-sm">
        <div className="flex w-full items-center justify-between gap-8 overflow-hidden text-white">
          <div className="min-w-0">
            <SubnetTokenName name={tokenAlpha.name ?? tokenAlpha.symbol} />
          </div>
          <div className="shrink-0">
            {/* no column heading here: the label says what the number is */}
            <span className="text-body-secondary text-xs">{t("Issued per day")}</span>{" "}
            <EmissionPerDay emission={option.emission} />
          </div>
        </div>
        {!!option.price && (
          <div className="flex w-full items-center justify-end gap-8 overflow-hidden text-body-secondary text-xs">
            <div className="shrink-0">
              <BittensorAlphaPrice
                taoTokenId={taoTokenId}
                symbol={tokenAlpha.symbol}
                price={option.price}
                priceChange24h={option.priceChange24h}
              />
            </div>
          </div>
        )}
      </div>
    </button>
  )
}
