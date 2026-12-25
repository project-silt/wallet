import { log } from "@common/log"
import { isAccountCompatibleWithNetwork } from "@core/domains/accounts/helpers"
import type { Account } from "@core/domains/keyring/exports"
import { getAccountGenesisHash } from "@core/domains/keyring/exports"
import type { Address } from "@core/types/base"
import type {
  DotNetwork,
  DotNetworkId,
  Network,
  NetworkId,
  NetworkList,
} from "@talismn/chaindata-provider"
import { encodeAddressSs58, isAddressEqual, normalizeAddress } from "@talismn/crypto"
import { useAccountByAddress, useAccounts } from "@ui/state/accounts"
import { useNetworkByGenesisHash, useNetworkById, useNetworksMapById } from "@ui/state/chaindata"
import { copyAddress } from "@ui/util/copyAddress"
import { getBase64ImageFromUrl } from "@ui/util/getBase64ImageFromUrl"
import { provideContext } from "@ui/util/provideContext"
import { useCallback, useEffect, useMemo, useState } from "react"

import type { CopyAddressWizardInputs } from "./types"
import { useCopyAddressModal } from "./useCopyAddressModal"

export type CopyAddressWizardPage = "account" | "copy"
type CopyAddressWizardState = CopyAddressWizardInputs & { route: CopyAddressWizardPage }

const isAccountCompatibleWithChain = (
  accounts: Account[],
  chainsMap: NetworkList,
  address: Address | undefined | null,
  networkId: NetworkId | undefined | null
) => {
  if (!address || !networkId) return true

  const chain = networkId ? chainsMap[networkId] : null
  const account = accounts.find((a) => address && isAddressEqual(a.address, address))

  if (!account || !chain) {
    log.warn("unknown account/chain compatibility", { account, chain, address, chainId: networkId })
    return true
  }

  return isAccountCompatibleWithNetwork(chain as unknown as DotNetwork, account)
}

const getNextRoute = (inputs: CopyAddressWizardInputs): CopyAddressWizardPage => {
  if (!inputs.address) return "account"

  return "copy"
}

const getFormattedAddress = (address?: Address, network?: Network | null) => {
  if (!address) return null

  try {
    if (network?.platform === "polkadot") {
      return encodeAddressSs58(address, network.prefix)
    } else {
      return normalizeAddress(address)
    }
  } catch (err) {
    log.error("Failed to format address", { err })
  }

  return null
}

// The QR library loads the logo itself, and the page's security policy lets it load the wallet's
// own files but no data: address.
const getQrLogo = async (address: string | null, network?: Network | null) => {
  const logo = address && network?.logo
  if (!logo) {
    return undefined
  }

  if (logo.startsWith("/")) return logo

  try {
    // firefox can't detect svg size if not specified, enforce 300x300
    const data = await getBase64ImageFromUrl(logo, { width: 300, height: 300 })
    return data?.startsWith("data:image") ? data : undefined
  } catch {
    return undefined
  }
}

const useCopyAddressWizardProvider = ({ inputs }: { inputs: CopyAddressWizardInputs }) => {
  const { open, close } = useCopyAddressModal()

  const [state, setState] = useState<CopyAddressWizardState>(() => ({
    ...inputs,
    route: getNextRoute(inputs),
  }))

  const network = useNetworkById(state.networkId)

  const formattedAddress = useMemo(
    () => getFormattedAddress(state.address, network),
    [network, state]
  )

  const [isLogoLoaded, setIsLogoLoaded] = useState(false)
  const [logo, setLogo] = useState<string>()
  useEffect(() => {
    setIsLogoLoaded(false)
    getQrLogo(formattedAddress, network)
      .then(setLogo)
      .finally(() => setIsLogoLoaded(true))
  }, [network, formattedAddress])

  const setStateAndUpdateRoute = useCallback((updates: Partial<CopyAddressWizardInputs>) => {
    setState((prev) => {
      const newState = { ...prev, ...updates } as CopyAddressWizardState
      return { ...newState, route: getNextRoute(newState) }
    })
  }, [])

  const accounts = useAccounts()
  const networksMap = useNetworksMapById({ activeOnly: true, includeTestnets: true })

  const setChainId = useCallback(
    (chainId: DotNetworkId | null) => {
      // if account & chain are not compatible, clear address
      const address = isAccountCompatibleWithChain(accounts, networksMap, state.address, chainId)
        ? state.address
        : undefined

      setStateAndUpdateRoute({ networkId: chainId, address })
    },
    [accounts, networksMap, setStateAndUpdateRoute, state.address]
  )

  const setAddress = useCallback(
    (address: Address) => {
      if (state.networkId) {
        const chainId = isAccountCompatibleWithChain(
          accounts,
          networksMap,
          address,
          state.networkId
        )
          ? state.networkId
          : undefined
        setStateAndUpdateRoute({ address, networkId: chainId })
      } else setStateAndUpdateRoute({ address })
    },
    [accounts, networksMap, setStateAndUpdateRoute, state.networkId]
  )

  const goToAddressPage = useCallback(() => {
    setState((prev) => ({ ...prev, route: "account" }))
  }, [])

  // If chain restricted account, automatically select the chain
  const account = useAccountByAddress(state.address)
  const targetChain = useNetworkByGenesisHash(getAccountGenesisHash(account))
  useEffect(() => {
    if (targetChain) setChainId(targetChain.id)
  }, [setChainId, targetChain])

  // called at the end of the wizard
  // asIs: the user switched to the 5… form, and copies what they see
  const copy = useCallback(
    async (asIs = false) => {
      if (!formattedAddress) return

      const onQrClick = () => {
        open({
          address: state.address,
          networkId: state.networkId,
          qr: true,
        })
      }

      if (await copyAddress(formattedAddress, onQrClick, asIs)) close()
    },
    [close, formattedAddress, open, state]
  )

  // shortcut called before the last screen of the wizard
  const copySpecific = useCallback(
    async (address: string, chainId?: string | null) => {
      const chain = chainId ? networksMap[chainId] : null
      const formattedAddress =
        chain?.platform === "polkadot" ? encodeAddressSs58(address, chain.prefix) : address
      const onQrClick = () => {
        open({ address, networkId: chainId, qr: true })
      }

      if (await copyAddress(formattedAddress, onQrClick)) close()
    },
    [close, networksMap, open]
  )

  const ctx = {
    inputs,
    ...state,
    formattedAddress,
    logo,
    goToAddressPage,
    setChainId,
    setAddress,
    network,
    copy,
    copySpecific,
    isLogoLoaded,
  }

  return ctx
}

export const [CopyAddressWizardProvider, useCopyAddressWizard] = provideContext(
  useCopyAddressWizardProvider
)
