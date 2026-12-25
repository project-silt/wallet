import { getAccountGenesisHash } from "@core/domains/keyring/exports"
import { getNetworkGenesisHash } from "@talismn/chaindata-provider"
import { getAccountPlatformFromAddress, isAddressEqual } from "@talismn/crypto"
import { AlertCircleIcon, CopyIcon, InfoIcon, LoaderIcon } from "@talismn/icons"
import { Button } from "@ui/components/Button"
import { FadeIn } from "@ui/components/FadeIn"
import { PillButton } from "@ui/components/PillButton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/Tooltip"
import { FullAddress } from "@ui/domains/Account/FullAddress"
import { useFormattedAddress } from "@ui/hooks/useFormattedAddress"
import { isEarlier, mayReceive, useEarlierUse } from "@ui/silt/earlierAccount"
import { FaucetLink } from "@ui/silt/faucet"
import { useAccountByAddress, useAccounts } from "@ui/state/accounts"
import { useNetworkById } from "@ui/state/chaindata"
import { useShownAddress } from "@ui/state/siltAddresses"
import { cn } from "@ui/util/cn"
import { shortenAddress } from "@ui/util/shortenAddress"
import { type FC, useMemo } from "react"
import { Trans, useTranslation } from "react-i18next"
import { AccountIcon } from "../Account/AccountIcon"
import { AccountTypeIcon } from "../Account/AccountTypeIcon"
import { Address } from "../Account/Address"
import { EarlierAccountMessage } from "../Account/EarlierAccountNotice"
import { NetworkLogo } from "../Networks/NetworkLogo"
import { CopyAddressLayout } from "./CopyAddressLayout"
import { TextQrCode } from "./TextQrCode"
import { useCopyAddressWizard } from "./useCopyAddressWizard"

const QR_IMAGE_OPTIONS = {
  imageSize: 0.3,
  margin: 5,
}

type AddressPillButtonProps = {
  address?: string | null
  genesisHash?: `0x${string}` | null
  className?: string
  onClick?: () => void
}

const AddressPillButton: FC<AddressPillButtonProps> = ({
  address,
  genesisHash,
  className,
  onClick,
}) => {
  const account = useAccountByAddress(address as string)

  const [name, accountGenesisHash] = useMemo(() => {
    if (account) return [account.name, getAccountGenesisHash(account)]
    return [undefined, undefined]
  }, [account])

  const formattedAddress = useFormattedAddress(
    address ?? undefined,
    accountGenesisHash ?? genesisHash
  )

  if (!address) return null

  return (
    <PillButton className={cn("h-16 max-w-[240px] px-4!", className)} onClick={onClick}>
      <div className="flex h-16 max-w-full flex-nowrap items-center gap-4 overflow-x-hidden text-base text-body">
        <AccountIcon className="text-lg!" address={address} genesisHash={accountGenesisHash} />
        <div className="grow truncate leading-base">
          {name ?? <Address address={formattedAddress} startCharCount={6} endCharCount={6} />}
        </div>
        <AccountTypeIcon type={account?.type} className="text-primary" />
      </div>
    </PillButton>
  )
}

type NetworkPillButtonProps = {
  chainId?: string | null
  className?: string
  onClick?: () => void
}

const NetworkPillButton: FC<NetworkPillButtonProps> = ({ chainId, className, onClick }) => {
  const chain = useNetworkById(chainId as string)

  if (!chain) return null

  return (
    <PillButton className={cn("h-16 px-4! py-2!", className)} onClick={onClick}>
      <div className="flex flex-nowrap items-center gap-4 text-base text-body">
        <div className="shrink-0">
          <NetworkLogo className="text-lg!" networkId={chain.id} />
        </div>
        <div>{chain.name}</div>
      </div>
    </PillButton>
  )
}

const ExternalAddressWarning = () => {
  const { t } = useTranslation()
  const { address } = useCopyAddressWizard()

  const accounts = useAccounts("owned")

  const showWarning = useMemo(() => {
    if (!address || !accounts) return false
    return !accounts.some((account) => isAddressEqual(account.address, address))
  }, [accounts, address])

  if (!showWarning) return null

  return (
    <div className="mb-6 flex items-center justify-center gap-4 text-alert-warn text-xs">
      <AlertCircleIcon />
      <div>{t("This address is an external account")}</div>
    </div>
  )
}

const CopyButton = () => {
  const { copy } = useCopyAddressWizard()
  const { t } = useTranslation()

  return (
    <>
      <ExternalAddressWarning />
      <Button fullWidth primary icon={CopyIcon} onClick={() => copy()}>
        {t("Copy address")}
      </Button>
    </>
  )
}

export const CopyAddressCopyForm = () => {
  const { networkId, formattedAddress, logo, network, isLogoLoaded, goToAddressPage } =
    useCopyAddressWizard()

  const platform = useMemo(() => {
    return formattedAddress ? getAccountPlatformFromAddress(formattedAddress) : null
  }, [formattedAddress])

  // the 5… Silt address, the only form ever shown (Lee, Dec 17): the address, its QR and the copy
  const shownAddress = useShownAddress(formattedAddress)

  const { t } = useTranslation()

  const account = useAccountByAddress(formattedAddress)
  const earlier = isEarlier(account) && account ? account.address : undefined
  const use = useEarlierUse(earlier ? [earlier] : [])[earlier ?? ""]
  const canReceive = !earlier || mayReceive(use)

  if (!formattedAddress) return null

  return (
    <CopyAddressLayout title={t("Copy address")}>
      <div className="flex h-full w-full flex-col items-center px-12 pb-12">
        <div className="flex w-full flex-col gap-4 rounded bg-grey-900 px-8 py-4">
          <div className="flex h-16 w-full items-center justify-between text-body-secondary">
            <div>{t("Account")}</div>
            <div>
              <AddressPillButton
                address={formattedAddress}
                genesisHash={getNetworkGenesisHash(network)}
                onClick={goToAddressPage}
              />
            </div>
          </div>
          {networkId !== undefined && (
            <div className="flex h-16 w-full items-center justify-between text-body-secondary">
              <div>{t("Network")}</div>
              <div>
                <NetworkPillButton chainId={networkId} />
              </div>
            </div>
          )}
        </div>
        {!canReceive && (
          <div className="flex w-full grow flex-col items-center justify-center gap-12">
            {use ? (
              <EarlierAccountMessage
                use={use}
                advice={t(
                  "To receive SILT, import the same recovery words under Add account, or create a new account."
                )}
              />
            ) : (
              <LoaderIcon className="animate-spin-slow text-xl" />
            )}
          </div>
        )}
        <div
          className={cn(
            "flex w-full grow flex-col items-center justify-center gap-12",
            !canReceive && "hidden"
          )}
        >
          <div className="h-52.5 w-52.5 rounded-lg bg-[#ffffff] p-8">
            {canReceive && isLogoLoaded && shownAddress && (
              <FadeIn>
                <TextQrCode data={shownAddress} image={logo} imageOptions={QR_IMAGE_OPTIONS} />
              </FadeIn>
            )}
          </div>
          {canReceive && platform === "polkadot" && (
            <div className="flex flex-col items-center gap-1 text-center text-body-secondary leading-paragraph">
              <div>
                <Trans
                  t={t}
                  defaults="Your <Highlight>{{name}} <Tooltip /></Highlight> address"
                  values={{ name: network ? network.name : `Silt` }}
                  components={{
                    Highlight: <span className="text-body" />,
                    Tooltip: (
                      <Tooltip>
                        <TooltipTrigger>
                          <InfoIcon className="inline align-middle text-xs hover:text-body" />
                        </TooltipTrigger>
                        <TooltipContent>
                          {network
                            ? t(
                                "Only use this address for receiving assets on the {{name}} network.",
                                {
                                  name: network.name,
                                }
                              )
                            : t("This address is not specific to a network. Use at your own risk.")}
                        </TooltipContent>
                      </Tooltip>
                    ),
                  }}
                />
              </div>
              <div className="flex items-center gap-4">
                {network ? (
                  <NetworkLogo className="text-lg" networkId={network.id} />
                ) : (
                  <AccountIcon
                    type="polkadot-identicon"
                    className="text-lg! [&>div]:block"
                    address={formattedAddress}
                  />
                )}
                <Tooltip>
                  <TooltipTrigger>
                    <div className="leading-none">{shortenAddress(shownAddress ?? "", 5, 5)}</div>
                  </TooltipTrigger>
                  <TooltipContent>
                    <FullAddress address={shownAddress} />
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
          )}
        </div>

        {canReceive && (
          <>
            <EarlierAccountMessage use={use} className="mb-6" />
            <CopyButton />
            {/* testnet only (4.4.3) */}
            <FaucetLink address={formattedAddress} className="mt-6" />
          </>
        )}
      </div>
    </CopyAddressLayout>
  )
}
