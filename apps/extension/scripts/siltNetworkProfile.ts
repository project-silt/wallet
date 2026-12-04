/** Each distribution can pin one public chain, in addition to loopback RPCs. */
export function siltNetworkProfile(env: Readonly<Record<string, string | undefined>>) {
  const mainnet = env.SILT_MAINNET_RPC !== undefined || env.SILT_MAINNET_GENESIS !== undefined
  const testnet = env.SILT_TESTNET_RPC !== undefined || env.SILT_TESTNET_GENESIS !== undefined
  if (!mainnet && !testnet) return null
  if (mainnet && testnet) throw new Error("Choose one public Silt network per wallet build.")
  const prefix = mainnet ? "SILT_MAINNET" : "SILT_TESTNET"
  const endpoint = env[`${prefix}_RPC`]
  const genesis = env[`${prefix}_GENESIS`]
  if (!endpoint || !genesis || !/^0x[0-9a-f]{64}$/i.test(genesis))
    throw new Error(`Set ${prefix}_RPC and a 32-byte ${prefix}_GENESIS together.`)
  const url = new URL(endpoint)
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.search || url.hash ||
      !/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/i.test(url.hostname) || /^[\d.]+$/.test(url.hostname))
    throw new Error("Use an HTTPS RPC hostname on the standard TLS port.")
  return { name: mainnet ? "Silt mainnet" : "Public testnet", endpoint: url.href,
    genesis: genesis.toLowerCase(), origin: url.origin }
}
