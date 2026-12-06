// The operator supplies this public file independently of the RPC server.
export const privatePreset = "private-testnet"

export function privateProfile(profile) {
  if (!profile || profile.format !== "silt-private-wallet-v1" ||
      typeof profile.genesis !== "string" || !/^0x[0-9a-f]{64}$/.test(profile.genesis) ||
      typeof profile.cert !== "string" ||
      profile.cert.length < 100 || profile.cert.length > 24000 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(profile.cert))
    throw new Error("Choose browser-wallet.json from your private Silt launcher.")
  const url = new URL(profile.endpoint)
  if (url.protocol !== "https:" || url.hostname !== "127.0.0.1" || !url.port ||
      url.pathname !== "/" || url.href !== profile.endpoint || url.search || url.hash || url.username || url.password)
    throw new Error("Private wallet profiles require a pinned HTTPS endpoint on a numeric loopback port.")
  // The embedded TLS implementation also checks the DER, key type, validity and hostname.
  return {format: profile.format, endpoint: url.href, genesis: profile.genesis, cert: profile.cert, ...(profile.scp ? {scp:profile.scp} : {})}
}

// Extension storage can reorder object keys. Roster equality must preserve the
// key-to-validator mapping across a browser restart and TLS certificate rotation.
export function scpTrustId(value) {
  return JSON.stringify(value, (_, v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v)
}
