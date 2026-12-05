// The production build supplies a fixed HTTPS endpoint and genesis hash.
type SiltNetwork = { endpoint: string; genesis: string }
declare const __SILT_PUBLIC_NETWORK__: (SiltNetwork & { name: string }) | null | undefined

export const publicSiltNetwork =
  typeof __SILT_PUBLIC_NETWORK__ === "undefined" ? null : __SILT_PUBLIC_NETWORK__

export const siltNetworkKey = "silt:network"

export async function getSiltNetwork(): Promise<SiltNetwork | null> {
  const saved = (await chrome.storage.local.get(siltNetworkKey))[siltNetworkKey] as
    | SiltNetwork
    | undefined
  return saved ?? publicSiltNetwork ?? null
}
