import type { Account } from "@core/domains/keyring/exports"
import { normalizeAddress } from "@talismn/crypto"
import { QrIcon } from "@talismn/icons"
import { IconButton } from "@ui/components/IconButton"
import { notify } from "@ui/components/Notifications"
import { earlierText, isEarlier, lookUpEarlier, mayReceive } from "@ui/silt/earlierAccount"
import { accountsMap$ } from "@ui/state/accounts"
import { shownAddress } from "@ui/state/siltAddresses"
import { shortenAddress } from "@ui/util/shortenAddress"
import { firstValueFrom } from "rxjs"
import i18next from "../../common/i18nConfig"

/** Undefined for anything but an earlier account of the wallet's own. */
const lookUpOwn = async (address: string) => {
  const accounts = await firstValueFrom(accountsMap$)
  let account: Account | undefined
  try {
    account = accounts[normalizeAddress(address)]
  } catch {
    // not an address of this kind
  }
  return account && isEarlier(account) ? lookUpEarlier(account.address) : undefined
}

/** `asIs`: copy exactly this address (it is the 5… Silt address either way, Lee Dec 17). */
export const copyAddress = async (account: string, onQrClick?: () => void, asIs = false) => {
  if (!account || account.toLowerCase().startsWith("javascript:")) return
  const address = asIs ? account : await shownAddress(account)

  const toastId = `copy_${address}`

  // The one place every screen copies an address through: an earlier account that can't be used on
  // mainnet, or that can't be checked there, isn't given out to receive on (audit WA-1).
  const use = await lookUpOwn(account)
  if (use && !mayReceive(use)) {
    notify(
      {
        type: "error",
        title: i18next.t(`Address not copied`),
        subtitle: i18next.t(earlierText(use) as string),
      },
      { toastId }
    )
    return false
  }
  const note = earlierText(use)

  try {
    await navigator.clipboard.writeText(address)
    notify(
      {
        type: note ? "warn" : "success",
        title: i18next.t(`Address copied`),
        subtitle: note ? i18next.t(note) : shortenAddress(address, 6, 6),
        right: onQrClick ? (
          <IconButton onClick={onQrClick}>
            <QrIcon />
          </IconButton>
        ) : undefined,
      },
      // set an id to prevent multiple clicks to display multiple notifications
      { toastId }
    )
    return true
  } catch {
    notify(
      {
        type: "error",
        title: i18next.t(`Copy failed`),
        subtitle: shortenAddress(address),
      },
      { toastId }
    )
    return false
  }
}
