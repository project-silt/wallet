import { getAccountGenesisHash } from "@core/domains/keyring/exports"
import { Modal } from "@ui/components/Modal"
import { PopupSizeModalContainer } from "@ui/components/PopupSizeModalContainer"
import { ScrollContainer } from "@ui/components/ScrollContainer"
import { SearchInputControlled } from "@ui/components/SearchInputControlled"
import { WizardModalDialog } from "@ui/components/WizardModalDialog"
import { AccountIcon } from "@ui/domains/Account/AccountIcon"
import { AccountTypeIcon } from "@ui/domains/Account/AccountTypeIcon"
import { SubnetTokenName } from "@ui/domains/Asset/TokenDisplaySymbol"
import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import { Tokens } from "@ui/domains/Asset/Tokens"
import { BittensorValidatorName } from "@ui/domains/Portfolio/AssetDetails/DashboardTokenBalances/BittensorValidatorName"
import { formatAmount } from "@ui/silt/chain/units"
import { useAccountByAddress } from "@ui/state/accounts"
import { cn } from "@ui/util/cn"
import { type FC, useCallback, useDeferredValue, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import type { SellPosition } from "./useSellPositions"

type Props = {
  isOpen: boolean
  onClose: () => void
  isLoading: boolean
  isError: boolean
  positions: SellPosition[]
  selectedId?: string | null
  onSelect: (position: SellPosition) => void
}

export const SwapSellPositionPickerModal: FC<Props> = ({
  isOpen,
  onClose,
  isLoading,
  isError,
  positions,
  selectedId,
  onSelect,
}) => {
  const { t } = useTranslation()
  const [searchSync, setSearch] = useState("")
  const search = useDeferredValue(searchSync)

  const filteredPositions = useMemo(() => {
    if (!search) return positions

    const lowerSearch = search.toLowerCase()
    return positions.filter((position) =>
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
  }, [positions, search])

  const handleSelect = useCallback(
    (position: SellPosition) => () => {
      onSelect(position)
      onClose()
    },
    [onSelect, onClose]
  )

  return (
    <Modal containerId="main" isOpen={isOpen} onDismiss={onClose}>
      <PopupSizeModalContainer id="swap-sell-position-picker-modal">
        <WizardModalDialog
          className="size-full border-none"
          title={t("Select position")}
          contentClassName="p-0"
          onCloseClick={onClose}
        >
          <div className="flex size-full flex-col overflow-hidden">
            <div className="p-12 pt-0">
              <SearchInputControlled
                containerClassName={cn(
                  "h-[2.25rem] w-full rounded-sm border border-field bg-field! px-4! text-sm ring-transparent focus-within:border-grey-700",
                  "[&>button>svg]:size-10 [&>input]:text-sm [&>svg]:size-8"
                )}
                placeholder={t("Search")}
                value={searchSync}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch("")}
              />
            </div>

            <ScrollContainer className="grow" innerClassName="bg-black-secondary">
              <div className="flex size-full flex-col">
                {filteredPositions.map((position) => (
                  <Position
                    key={position.id}
                    position={position}
                    isSelected={position.id === selectedId}
                    onClick={handleSelect(position)}
                  />
                ))}
                {!filteredPositions.length && (
                  <div className="p-10 text-body-secondary">
                    {isError
                      ? t("Your subnet tokens couldn't be read. Trying again.")
                      : isLoading
                        ? t("Reading your subnet tokens")
                        : !positions.length
                          ? t("You have no tokens of this subnet")
                          : t("No positions match your search")}
                  </div>
                )}
              </div>
            </ScrollContainer>
          </div>
        </WizardModalDialog>
      </PopupSizeModalContainer>
    </Modal>
  )
}

const Position: FC<{
  position: SellPosition
  isSelected?: boolean
  onClick?: () => void
}> = ({ position, isSelected, onClick }) => {
  const { t } = useTranslation()
  const account = useAccountByAddress(position.account.address)

  if (!account) return null

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-28 w-full shrink-0 items-center gap-4 overflow-hidden px-10 hover:bg-black-tertiary",
        isSelected && "bg-black-tertiary"
      )}
    >
      <TokenLogo tokenId={position.token.id} className="shrink-0 text-2xl" />
      <div className="flex grow flex-col gap-2 overflow-hidden">
        <div className="flex w-full justify-between gap-4 overflow-hidden text-sm">
          <div className="flex grow items-center gap-2">
            <AccountIcon
              className="shrink-0"
              address={position.account.address}
              genesisHash={getAccountGenesisHash(account)}
            />
            <div>{account.name}</div>
            <AccountTypeIcon type={account?.type} className="text-primary" />
          </div>
          <div className="flex items-center gap-2">
            <Tokens
              amount={formatAmount(position.amount, 9).replace(/,/g, "")}
              decimals={position.token.decimals}
              symbol={position.token.symbol}
            />
          </div>
        </div>
        <div className="flex w-full justify-between gap-4 overflow-hidden text-body-secondary text-xs">
          <div className="flex min-w-0 overflow-hidden whitespace-pre">
            <SubnetTokenName name={position.token.name ?? position.token.symbol} />
            <span className="shrink-0">{" | "}</span>
            {position.hotkey ? (
              <BittensorValidatorName hotkey={position.hotkey} />
            ) : (
              t("Not staked")
            )}
          </div>
        </div>
      </div>
    </button>
  )
}
