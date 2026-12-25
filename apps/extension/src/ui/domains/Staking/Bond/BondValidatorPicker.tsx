import { ChevronLeftIcon, LockIcon, UserIcon, XIcon } from "@talismn/icons"
import { IconButton } from "@ui/components/IconButton"
import { Modal } from "@ui/components/Modal"
import { ScrollContainer } from "@ui/components/ScrollContainer"
import { SearchInput } from "@ui/components/SearchInput"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { AccountIcon } from "@ui/domains/Account/AccountIcon"
import { Address } from "@ui/domains/Account/Address"
import { ValidatorLabel } from "@ui/domains/Staking/shared/ValidatorLabel"
import { stakeNetwork, yearlyRate } from "@ui/silt/chain/stakeReturn"
import { stakingChain, type ValidatorInfo, validators } from "@ui/silt/chain/staking"
import { percentText } from "@ui/silt/chain/subnetTools"
import { validatorNames, validatorText } from "@ui/silt/chain/validatorNames"
import { compact } from "@ui/silt/format"
import { LIVE } from "@ui/silt/live"
import { useSiltQuery } from "@ui/silt/useSiltQuery"
import { cn } from "@ui/util/cn"
import { type FC, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { DailyYield } from "../shared/DailyYield"

/** `yearly`: its return after its commission, shown a day; none for a waiting validator */
type ValidatorOption = ValidatorInfo & { label: string; yearly?: number }

const useValidatorOptions = (enabled: boolean) =>
  useSiltQuery(
    ["validatorOptions"],
    async ({ client }): Promise<ValidatorOption[]> => {
      const { activeEra } = await stakingChain(client)
      const all = await validators(client, activeEra)
      const stashes = all.map((v) => v.stash)
      const [names, network] = await Promise.all([
        // without the names the list still works, by address
        validatorNames(client, stashes, "stash").catch(() => undefined),
        stakeNetwork(client),
      ])
      const elected = new Map(network.validators.map((v) => [v.stash, v]))
      return all.map((v) => {
        const n = elected.get(v.stash)
        return {
          ...v,
          label: validatorText(v.stash, names?.[v.stash]),
          yearly: n?.active
            ? (yearlyRate(network.rewardPerDay, network.totalStaked, n.commission) ?? undefined)
            : undefined,
        }
      })
    },
    { enabled, refetchInterval: LIVE.figures }
  )

const percent = (value: number) => percentText(value)

export const ValidatorRow: FC<{
  option: ValidatorOption
  isSelected?: boolean
  onClick: () => void
}> = ({ option, isSelected, onClick }) => {
  const { t } = useTranslation()

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={option.blocked}
      data-testid="validator-row"
      className={cn(
        "flex h-28 w-full shrink-0 items-center gap-6 overflow-hidden px-12 pl-8 text-left hover:bg-grey-750 focus:bg-grey-700",
        "disabled:cursor-not-allowed disabled:opacity-50",
        isSelected && "bg-grey-800 text-body-secondary"
      )}
    >
      <AccountIcon address={option.stash} className="size-16 shrink-0 text-xl" />
      <div className="flex h-full grow flex-col justify-center gap-2 overflow-hidden">
        <div className="flex w-full justify-between gap-8 text-body text-sm">
          <div className="min-w-0">
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex min-w-0">
                  <ValidatorLabel text={option.label} />
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <Address address={option.stash} noShorten noTooltip />
              </TooltipContent>
            </Tooltip>
          </div>
          <div className="shrink-0">
            {option.yearly !== undefined && <DailyYield yearly={option.yearly} />}
          </div>
        </div>
        <div className="flex w-full justify-between text-body-secondary text-xs">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <LockIcon />
              <span>{compact(BigInt(option.totalBacking.toString()))} SILT</span>
            </div>
            <div className="inline-block size-2 rounded-full bg-body-disabled" />
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-2">
                  <UserIcon />
                  {option.nominators}
                </div>
              </TooltipTrigger>
              <TooltipContent>
                {t("{{count}} accounts stake here", { count: option.nominators })}
              </TooltipContent>
            </Tooltip>
            <div className="inline-block size-2 rounded-full bg-body-disabled" />
            <div>{t("Keeps {{fee}}", { fee: percent(option.commission) })}</div>
          </div>
          <div>
            {option.blocked ? t("Not taking stake") : option.active ? t("Active") : t("Waiting")}
          </div>
        </div>
      </div>
    </button>
  )
}

export const BondValidatorPicker: FC<{
  containerId: string
  isOpen: boolean
  selected: string | null
  onBackClick: () => void
  onCloseClick: () => void
  onSelected: (stash: string) => void
}> = ({ containerId, isOpen, selected, onBackClick, onCloseClick, onSelected }) => {
  const { t } = useTranslation()
  const [search, setSearch] = useState("")
  const { data, isLoading, error } = useValidatorOptions(isOpen)

  // active validators first: only they earn this era
  const options = useMemo(() => {
    const text = search.trim().toLowerCase()
    return (data ?? [])
      .filter((v) => `${v.label} ${v.stash}`.toLowerCase().includes(text))
      .sort((a, b) => Number(b.active) - Number(a.active))
  }, [data, search])

  return (
    <Modal
      containerId={containerId}
      isOpen={isOpen}
      onDismiss={onBackClick}
      className="relative z-50 size-full"
    >
      <div className="flex size-full grow flex-col bg-black">
        <header className="flex items-center justify-between p-10">
          <IconButton onClick={onBackClick}>
            <ChevronLeftIcon />
          </IconButton>
          <div>{t("Select validator")}</div>
          <IconButton onClick={onCloseClick}>
            <XIcon />
          </IconButton>
        </header>
        <div className="flex grow flex-col">
          <div className="flex min-h-fit w-full items-center gap-8 px-12 pb-8">
            <div className="mx-1 grow overflow-hidden px-1">
              <SearchInput onChange={setSearch} placeholder={t("Search by name")} />
            </div>
          </div>
          <ScrollContainer className="scrollable h-full w-full grow overflow-x-hidden border-grey-700 border-t bg-black-secondary">
            {options.map((option) => (
              <ValidatorRow
                key={option.stash}
                option={option}
                isSelected={option.stash === selected}
                onClick={() => onSelected(option.stash)}
              />
            ))}
            {!options.length && (
              <div className="p-12 text-center text-body-secondary text-sm">
                {data
                  ? t("No validators found")
                  : error
                    ? t("Can't read the validators: {{error}}", { error: error.message })
                    : isLoading && t("Loading validators")}
              </div>
            )}
            {!!options.length && (
              <p className="p-12 text-body-secondary text-xs leading-paragraph">
                {t(
                  "A simple daily rate from today’s numbers, after what the validator keeps. It changes as stake changes; it isn’t a promise."
                )}{" "}
                {t("Waiting validators earn nothing until they are active.")}
              </p>
            )}
          </ScrollContainer>
        </div>
      </div>
    </Modal>
  )
}
