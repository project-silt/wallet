export function publicTestnetProfile(endpoint?: string, genesis?: string) {
  if (!endpoint && !genesis) return null
  if (!endpoint || !genesis || !/^0x[0-9a-f]{64}$/i.test(genesis))
    throw new Error("Set SILT_TESTNET_RPC and a 32-byte SILT_TESTNET_GENESIS together.")
  const url = new URL(endpoint)
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.search || url.hash ||
      !/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/i.test(url.hostname) || /^[\d.]+$/.test(url.hostname))
    throw new Error("Use a single HTTPS testnet RPC hostname on the standard TLS port.")
  return { endpoint: url.href, genesis: genesis.toLowerCase(), origin: url.origin }
}
