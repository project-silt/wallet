import type { Token, TokenId } from "@talismn/chaindata-provider"
import { ChevronDownIcon, PlusIcon } from "@talismn/icons"
import { Modal } from "@ui/components/Modal"
import { WizardModalDialog } from "@ui/components/WizardModalDialog"
import { SubnetTokenName } from "@ui/domains/Asset/TokenDisplaySymbol"
import { TokenLogo } from "@ui/domains/Asset/TokenLogo"
import { TokenPicker } from "@ui/domains/Asset/TokenPicker"
import { useOpenClose } from "@ui/hooks/useOpenClose"
import { useToken } from "@ui/state/chaindata"
import { cn } from "@ui/util/cn"
import { type FC, memo, useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"

const PICKER_CONTAINER_ID = "swap-modal-token-picker"

type Props = {
  allowedTokenIds: string[] | undefined // todo rename, these are tokenIds
  selectedTokenId?: string | null
  onSelectTokenId: (tokenId: string) => void
}

export const SelectTokenButton: React.FC<Props> = memo(
  ({ allowedTokenIds, selectedTokenId, onSelectTokenId }) => {
    const { open, close, isOpen } = useOpenClose()

    const handleSelect = useCallback(
      (tokenId: TokenId) => {
        onSelectTokenId(tokenId)
        close()
      },
      [onSelectTokenId, close]
    )

    return (
      <>
        <OpenSelectorButton selectedTokenId={selectedTokenId} onClick={open} />
        <TokenPickerModal
          isOpen={isOpen}
          tokenId={selectedTokenId ?? null}
          allowedTokenIds={allowedTokenIds}
          onSelect={handleSelect}
          onDismiss={close}
        />
      </>
    )
  }
)

const TokenPickerModal: FC<{
  isOpen: boolean
  tokenId: TokenId | null
  allowedTokenIds: string[] | undefined
  onSelect: (tokenId: TokenId) => void
  onDismiss: () => void
}> = ({ isOpen, ...contentProps }) => {
  return (
    <Modal containerId="swap-modal" isOpen={isOpen} onDismiss={contentProps.onDismiss}>
      <TokenPickerModalContent {...contentProps} />
    </Modal>
  )
}

const TokenPickerModalContent: FC<{
  tokenId: TokenId | null
  allowedTokenIds: string[] | undefined
  onSelect: (tokenId: TokenId) => void
  onDismiss: () => void
}> = ({ tokenId, allowedTokenIds, onSelect, onDismiss }) => {
  const { t } = useTranslation()

  const assetIdSet = useMemo(() => new Set(allowedTokenIds), [allowedTokenIds])
  const tokenFilter = useCallback((token: Token) => assetIdSet.has(token.id), [assetIdSet])

  return (
    <WizardModalDialog
      className="border-none"
      contentClassName="p-0! relative"
      title={t("Select a token")}
      onBackClick={onDismiss}
      id={PICKER_CONTAINER_ID}
    >
      <TokenPicker
        selected={tokenId ?? undefined}
        allowUntransferable
        ownedOnly
        isInitializing={!allowedTokenIds}
        tokenFilter={tokenFilter}
        onSelect={onSelect}
        showEmptyBalances
      />
    </WizardModalDialog>
  )
}

const OpenSelectorButton = ({
  selectedTokenId,
  onClick,
}: {
  selectedTokenId?: string | null
  onClick: () => void
}) => {
  const { t } = useTranslation()
  const token = useToken(selectedTokenId ?? undefined)

  if (!token) {
    return (
      <BaseButton
        className="group overflow-hidden text-body-secondary text-sm hover:border-primary/20 hover:bg-primary/5 hover:text-body"
        onClick={onClick}
      >
        <div className="flex size-16 shrink-0 items-center justify-center rounded-full border border-transparent bg-grey-800 text-primary group-hover:border-primary/20">
          <PlusIcon className="size-9" />
        </div>
        <div className="flex items-center gap-2 overflow-hidden">
          <div className="truncate">{t("Select token")}</div>
          <ChevronDownIcon className="shrink-0" />
        </div>
      </BaseButton>
    )
  }

  return (
    <BaseButton onClick={onClick}>
      <TokenLogo tokenId={token.id} className="size-16 shrink-0" />
      <div className="flex flex-col items-start gap-1 overflow-hidden">
        <div className="w-full truncate text-left text-body text-sm">{token.symbol}</div>
        <div className="w-full truncate text-left text-body-secondary text-xs">
          <SubnetTokenName name={token.name || token.symbol} />
        </div>
      </div>
      <ChevronDownIcon className="shrink-0" />
    </BaseButton>
  )
}

const BaseButton: FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ className, ...props }) => (
  <button
    type="button"
    aria-haspopup="dialog"
    className={cn(
      "flex h-[44px] max-w-full items-center gap-4 overflow-hidden rounded-full border border-transparent px-2 text-body-secondary hover:bg-grey-750",
      className
    )}
    {...props}
  />
)
