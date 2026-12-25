// SPDX-License-Identifier: GPL-3.0-or-later
// "Get free test SILT" (4.4.3, Lee Dec 18 and 19 2026): on the testnet only, never on mainnet. It
// copies the account's address, which the faucet's page asks for, and opens the faucet. Shown on
// the Get started card, on Receive, in the account menu, and where an action lacks SILT.
import { FAUCET_URL } from "@common/constants"
import { ExternalLinkIcon } from "@talismn/icons"
import { cn } from "@ui/util/cn"
import { copyAddress } from "@ui/util/copyAddress"
import { type FC, useCallback } from "react"
import { useTranslation } from "react-i18next"
import { useNetwork } from "./hooks"

/** Lee's wording, the same everywhere (Dec 19 2026). */
export const FAUCET_TEXT = "Get free test SILT"
export const FAUCET_NOTE = "Copies your address and opens the faucet. Paste it there."

/** Whether the faucet is offered: on the testnet only. */
export const isFaucetNetwork = (networkId: string | undefined) => networkId === "testnet"

/** Copies `address` (if any), then opens the faucet in a new tab. */
export const openFaucet = async (address?: string) => {
  if (address) await copyAddress(address)
  window.open(FAUCET_URL, "_blank", "noopener,noreferrer")
}

/** Whether the faucet is offered here, and how to open it for an account. */
export const useFaucet = () => {
  const isTestnet = isFaucetNetwork(useNetwork()?.id)
  const open = useCallback((address?: string) => openFaucet(address), [])
  return { isTestnet, open }
}

/** A small link-style button, or nothing off the testnet. */
export const FaucetLink: FC<{ address?: string; className?: string }> = ({
  address,
  className,
}) => {
  const { t } = useTranslation()
  const { isTestnet, open } = useFaucet()
  if (!isTestnet) return null
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center gap-2 text-primary text-sm underline-offset-2 hover:underline",
        className
      )}
      onClick={() => void open(address)}
      title={t(FAUCET_NOTE)}
      data-testid="faucet-link"
    >
      {t(FAUCET_TEXT)}
      <ExternalLinkIcon className="size-[1em] shrink-0" />
    </button>
  )
}
