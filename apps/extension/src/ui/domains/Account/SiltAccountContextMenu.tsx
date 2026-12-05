import type { Account } from "@core/domains/keyring/exports"
import { MoreHorizontalIcon } from "@talismn/icons"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@ui/components/ContextMenu"
import { useAccountToggleIsPortfolio } from "@ui/hooks/useAccountToggleIsPortfolio"
import { useCopyToClipboard } from "@ui/hooks/useCopyToClipboard"
import { useAccountExportModal } from "./AccountExportModal"
import { useAccountRemoveModal } from "./AccountRemoveModal"
import { useAccountRenameModal } from "./AccountRenameModal"

export function SiltAccountContextMenu({ account }: { account: Account }) {
  const copy = useCopyToClipboard()
  const { canToggleIsPortfolio, toggleIsPortfolio, toggleLabel } = useAccountToggleIsPortfolio(account)
  const { open: exportBackup } = useAccountExportModal()
  const { open: rename } = useAccountRenameModal()
  const { open: remove } = useAccountRemoveModal()
  return (
    <ContextMenu placement="bottom-end">
      <ContextMenuTrigger aria-label={`Actions for ${account.name || "account"}`} className="rounded p-6">
        <MoreHorizontalIcon />
      </ContextMenuTrigger>
      <ContextMenuContent className="z-50 flex flex-col rounded border border-grey-800 bg-black p-2 shadow-lg">
        {canToggleIsPortfolio && <ContextMenuItem onClick={toggleIsPortfolio}>{toggleLabel}</ContextMenuItem>}
        <ContextMenuItem onClick={() => copy(account.address)}>Copy address</ContextMenuItem>
        <ContextMenuItem onClick={() => rename(account)}>Rename</ContextMenuItem>
        {account.type === "keypair" && ["silt-ml-dsa-65", "silt-sr25519"].includes(account.curve) &&
          <ContextMenuItem onClick={() => exportBackup(account)}>{account.curve === "silt-sr25519" ? "Export historical backup" : "Export encrypted backup"}</ContextMenuItem>}
        <ContextMenuItem onClick={() => remove(account)}>Remove account</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
