import { getAccountGenesisHash } from "@core/domains/keyring/exports"
import { ScrollContainer } from "@ui/components/ScrollContainer"
import { SearchInputControlled } from "@ui/components/SearchInputControlled"
import { AccountIcon } from "@ui/domains/Account/AccountIcon"
import { AccountTypeIcon } from "@ui/domains/Account/AccountTypeIcon"
import { SubnetTokenName } from "@ui/domains/Asset/TokenDisplaySymbol"
import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import { TokensAndFiat } from "@ui/domains/Asset/TokensAndFiat"
import { BittensorValidatorName } from "@ui/domains/Portfolio/AssetDetails/DashboardTokenBalances/BittensorValidatorName"
import { cn } from "@ui/util/cn"
import { type FC, useCallback, useDeferredValue, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { BittensorStakingModalHeader } from "../../components/BittensorModalHeader"
import { BittensorModalLayout } from "../../components/BittensorModalLayout"
import { useBittensorBondModal } from "../../hooks/useBittensorBondModal"
import { useBittensorBondWizard } from "../../hooks/useBittensorBondWizard"
import {
  type BittensorStakingPosition,
  useBittensorStakingPositions,
} from "../../hooks/useBittensorStakingPositions"

export const BittensorStakingPositionSelect = () => {
  const { t } = useTranslation()
  const [searchSync, setSearch] = useState<string>("")
  const search = useDeferredValue(searchSync)
  const { close } = useBittensorBondModal()

  const {
    networkId,
    netuid,
    position: currentPosition,
    setPosition,
    setStep,
  } = useBittensorBondWizard()

  const { positions, isLoading, isError } = useBittensorStakingPositions(networkId)

  const filteredPositions = useMemo(() => {
    // When opened from a specific subnet row, only show positions for that subnet
    let result = positions
    if (netuid !== null && netuid !== undefined) {
      result = result.filter((p) => p.netuid === netuid)
    }

    if (!search) return result

    const lowerSearch = search.toLowerCase()
    return result.filter((position) =>
      [
        position.token.symbol,
        position.token.name,
        position.hotkey,
        position.account.name,
        position.validatorName,
        position.account.address,
      ]
        .join()
        .toLowerCase()
        .includes(lowerSearch)
    )
  }, [positions, search, netuid])

  const handleSelect = useCallback(
    (position: BittensorStakingPosition) => () => {
      setPosition(position)
    },
    [setPosition]
  )

  return (
    <BittensorModalLayout
      header={
        <BittensorStakingModalHeader
          title={t("Select position")}
          withClose
          onBackClick={currentPosition ? () => setStep("form") : undefined}
          onCloseModal={close}
        />
      }
    >
      <div className="flex size-full flex-col overflow-hidden">
        <div className="p-12 pt-0">
          <SearchInputControlled
            containerClassName={cn(
              "h-[2.25rem] w-full rounded-sm border border-field bg-field! px-4! text-sm ring-transparent focus-within:border-grey-700",
              "[&>button>svg]:size-10 [&>input]:text-sm [&>svg]:size-8",
              "@2xl:h-[2.75rem] @2xl:[&>input]:text-base @2xl:[&>svg]:size-10"
            )}
            placeholder={t("Search")}
            value={searchSync}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch("")}
          />
        </div>

        <ScrollContainer className="grow" innerClassName="bg-black-secondary">
          <div className="flex size-full flex-col">
            {!isError &&
              filteredPositions.map((position) => (
                <Position
                  key={position.id}
                  position={position}
                  isSelected={position.id === currentPosition?.id}
                  onClick={handleSelect(position)}
                />
              ))}
            {isError && (
              <div className="p-10 text-alert-warn">
                {t("Your staked tokens couldn't be read. Trying again.")}
              </div>
            )}
            {isLoading && (
              <div className="animate-pulse p-10 text-body-secondary">
                {t("Reading your staked tokens")}
              </div>
            )}
            {!filteredPositions.length && !isLoading && !isError && (
              <div className="p-10 text-body-secondary">
                {!positions.length
                  ? t("No staking positions available")
                  : t("No staking positions match your search")}
              </div>
            )}
          </div>
        </ScrollContainer>
      </div>
    </BittensorModalLayout>
  )
}

const Position: FC<{
  position: BittensorStakingPosition
  isSelected?: boolean
  onClick?: () => void
}> = ({ position, isSelected, onClick }) => {
  const { account, token } = position

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-28 w-full shrink-0 items-center gap-4 overflow-hidden px-10 hover:bg-black-tertiary",
        isSelected && "bg-black-tertiary"
      )}
    >
      <TokenLogo tokenId={token.id} className="shrink-0 text-2xl" />
      <div className="flex grow flex-col gap-2 overflow-hidden">
        <div className="flex w-full justify-between gap-4 overflow-hidden text-sm">
          <div className="flex grow items-center gap-2">
            <AccountIcon
              className="shrink-0"
              address={account.address}
              genesisHash={getAccountGenesisHash(account)}
            />
            <div>{account.name}</div>
            <AccountTypeIcon type={account?.type} className="text-primary" />
          </div>
          <div className="flex items-center gap-2">
            <TokensAndFiat tokenId={token.id} planck={position.amount} noFiat isBalance noCountUp />
          </div>
        </div>
        <div className="flex w-full justify-between gap-4 overflow-hidden text-body-secondary text-xs">
          <div className="flex min-w-0 overflow-hidden whitespace-pre">
            <SubnetTokenName name={token.name ?? token.symbol} />
            <span className="shrink-0">{" | "}</span>
            <BittensorValidatorName hotkey={position.hotkey} />
          </div>
        </div>
      </div>
    </button>
  )
}
